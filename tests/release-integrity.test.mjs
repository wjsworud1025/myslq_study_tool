import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {Database,connection,query} from '../server/db.mjs';
import {importCSV} from '../server/csv.mjs';

test('grid rejects lossy conversions and preserves user transactions and named savepoints', async () => {
  const c = await connection({host:'127.0.0.1',port:3308,user:'root',database:'astara_validation'});
  try {
    const norm = p => resolve(p).replaceAll('\\','/').replace(/\/$/,'').toLowerCase();
    assert.equal(norm((await query(c,'SELECT @@datadir')).rows[0][0]),norm('.local/mysql-data'));
    await query(c,'CREATE TEMPORARY TABLE release_integrity (id INT PRIMARY KEY, name VARCHAR(3), amount TINYINT) ENGINE=InnoDB');
    await query(c,"INSERT INTO release_integrity VALUES (1,'old',1),(2,'old',2)");
    const db = new Database({history(){}}), s = {id:'integrity',c,connected:true,stateKnown:true,profile:{history:false},autocommit:true,inTransaction:false};
    db.sessions.set(s.id,s);
    db.metadata = async () => ({engine:'InnoDB',columns:[{name:'id',key:'PRI',extra:''},{name:'name',extra:''},{name:'amount',extra:''}]});
    const body = (column,value) => ({database:'astara_validation',table:'release_integrity',original:{id:'1',name:'old',amount:'1'},changes:[{column,value}],confirmed:true});
    for (const mode of ['', 'STRICT_TRANS_TABLES']) {
      await query(c,"SET SESSION sql_mode='"+mode+"'");
      for (const manual of [false,true]) {
        if (manual) {
          await query(c,'START TRANSACTION');
          await query(c,"UPDATE release_integrity SET name='pre' WHERE id=2");
          await query(c,'SAVEPOINT astara_edit');
        }
        await db.refreshState(s);
        for (const [column,value] of [['name','abcdef'],['amount','999']]) {
          await assert.rejects(db.edit(s.id,body(column,value)), /경고|too long|Out of range/);
          assert.deepEqual((await query(c,'SELECT name,amount FROM release_integrity WHERE id=1')).rows,[['old','1']]);
          assert.equal(s.busy,false);
        }
        if (manual) {
          await db.edit(s.id,body('name','new'));
          await query(c,'ROLLBACK TO SAVEPOINT astara_edit');
          assert.deepEqual((await query(c,'SELECT name FROM release_integrity ORDER BY id')).rows,[['old'],['pre']]);
          await query(c,'ROLLBACK');
        }
      }
    }
  } finally { c.destroy(); }
});

function csvHarness(fail) {
  let committed=0, pending=0, starts=0; const commands=[];
  const c={query(sql,cb){
    commands.push(sql);
    if(sql==='START TRANSACTION') {starts++;if(fail==='next-start' && starts===2)return cb(Error('connection lost before next batch'));pending=0;return cb(null,{});}
    if(sql.startsWith('INSERT')) {if(fail==='insert' && pending===1)return cb(Error('insert failed'));pending++;return cb(null,{warningStatus:0});}
    if(sql==='COMMIT') {committed+=pending;pending=0;if(fail==='commit')return cb(Object.assign(Error('COMMIT acknowledgement lost'),{code:'PROTOCOL_CONNECTION_LOST',fatal:true}));return cb(null,{});}
    if(sql==='ROLLBACK') {pending=0;return cb(null,{});}
    throw Error(sql);
  }};
  const s={id:'mock',c,busy:false,stateKnown:true,inTransaction:false};
  const db={get:()=>s,metadata:async()=>({engine:'InnoDB',columns:[{name:'id',type:'int',nullable:false,extra:''}]}),refreshState:async()=>{},cache:new Map()};
  return {db,s,commands,committed:()=>committed};
}
const csvBody = (count,mode='atomic') => ({database:'mock',table:'t',base64:Buffer.from('id\n'+Array.from({length:count},(_,i)=>i+1).join('\n')).toString('base64'),mapping:['id'],confirmed:true,mode});
test('lost connection during callback query is marked disconnected and refuses reuse', async () => {
  const killer=await connection({host:'127.0.0.1',port:3308,user:'root',database:'astara_validation'});
  const db=new Database({history(){}});
  try {
    const norm=p=>resolve(p).replaceAll('\\','/').replace(/\/$/,'').toLowerCase();
    assert.equal(norm((await query(killer,'SELECT @@datadir')).rows[0][0]),norm('.local/mysql-data'));
    const connected=await db.connect({host:'127.0.0.1',port:3308,user:'root',database:'astara_validation',history:false});
    const s=db.get(connected.id);
    const pending=query(s.c,'SELECT SLEEP(10)').catch(e=>e);
    await query(killer,'KILL CONNECTION '+Number(s.threadId));
    const error=await pending;
    assert.ok(error instanceof Error);
    await db.refreshState(s);
    assert.equal(s.connected,false);assert.equal(s.stateKnown,false);
    assert.throws(()=>db.get(s.id),/연결이 끊겼습니다/);
  } finally { db.close();killer.destroy(); }
});
test('CSV reports uncertain COMMIT separately and never claims the batch was rolled back', async () => {
  const h=csvHarness('commit'), r=await importCSV(h.db,'mock',csvBody(2));
  assert.equal(h.committed(),2);assert.equal(r.outcome,'unknown');assert.equal(r.committedRows,0);
  assert.deepEqual(r.uncertainRecords,{from:2,to:3});assert.equal(r.failedRecord,undefined);
  assert.ok(!h.commands.includes('ROLLBACK'));assert.equal(h.s.busy,false);
});
test('CSV preserves confirmed count when next batch cannot start', async () => {
  const h=csvHarness('next-start'),r=await importCSV(h.db,'mock',csvBody(201,'chunks'));
  assert.equal(h.committed(),200);assert.equal(r.committedRows,200);assert.equal(r.outcome,'failed');assert.equal(r.failedRecord,202);
});
test('CSV ordinary insert failures roll back with no committed rows', async () => {
  const h=csvHarness('insert'),r=await importCSV(h.db,'mock',csvBody(2));
  assert.equal(h.committed(),0);assert.equal(r.committedRows,0);assert.equal(r.outcome,'failed');assert.ok(h.commands.includes('ROLLBACK'));
});
test('grid COMMIT acknowledgement loss is explicitly uncertain; source session mismatch is blocked', async () => {
  const commands=[];
  const c={query(sql,cb){commands.push(sql);
    if(sql.startsWith('SELECT *'))return cb(null,[['1','old']],[{name:'id'},{name:'name'}]);
    if(sql==='COMMIT')return cb(Object.assign(Error('lost after COMMIT'),{code:'PROTOCOL_CONNECTION_LOST',fatal:true}));
    cb(null,{affectedRows:1});
  }};
  const db=new Database({history(){}}), s={id:'mock',c,connected:true,stateKnown:true,profile:{history:false},autocommit:true,inTransaction:false};
  db.sessions.set(s.id,s);db.refreshState=async()=>{};
  db.metadata=async()=>({engine:'InnoDB',columns:[{name:'id',key:'PRI',extra:''},{name:'name',extra:''}]});
  const b={database:'mock',table:'t',original:{id:'1',name:'old'},changes:[{column:'name',value:'new'}],confirmed:true};
  await assert.rejects(db.edit(s.id,b),e=>e.code==='ASTARA_COMMIT_UNKNOWN' && /이미 반영/.test(e.message));
  assert.ok(!commands.includes('ROLLBACK'));assert.equal(s.stateKnown,false);assert.equal(s.busy,false);
  db.jobs.set('old',{sessionId:'other'});
  await assert.rejects(db.edit(s.id,{...b,sourceJobId:'old'}),/조회 결과의 연결/);
});
