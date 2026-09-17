import test from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {Database,connection,query} from '../server/db.mjs';
import {importCSV} from '../server/csv.mjs';
import {stringify} from 'csv-stringify/sync';

test('grid edits and CSV preserve literal values in both SQL modes without changing another row',async()=>{
 const c=await connection({host:'127.0.0.1',port:3308,user:'root',database:'astara_validation'});
 try{
  const normalize=p=>resolve(p).replaceAll('\\','/').replace(/\/$/,'').toLowerCase();
  assert.equal(normalize((await query(c,'SELECT @@datadir')).rows[0][0]),normalize('.local/mysql-data'));
  await query(c,'CREATE TEMPORARY TABLE `release?edit` (id INT PRIMARY KEY, name VARCHAR(200)) ENGINE=InnoDB');
  const db=new Database({history(){}});
  const session={id:'release',c,connected:true,stateKnown:true,autocommit:true,inTransaction:false,profile:{history:false}};
  db.sessions.set(session.id,session);
  db.metadata=async()=>({engine:'InnoDB',columns:[{name:'id',key:'PRI',extra:'',type:'int',nullable:false},{name:'name',key:'',extra:'',type:'varchar(200)',nullable:true}]});
  for(const mode of ['', 'NO_BACKSLASH_ESCAPES']){
   await query(c,"SET SESSION sql_mode='"+mode+"'");await db.refreshState(session);
   await query(c,'DELETE FROM `release?edit`');
   await query(c,"INSERT INTO `release?edit` VALUES(1,'row one'),(2,'row two')");
   let name='row two';
   for(const value of ["O'Reilly", "x', id = 99 WHERE id = 1 -- ", '한글\\path\0끝', '', null]){
    const body={database:'astara_validation',table:'release?edit',original:{id:'2',name},changes:[{column:'name',value}]};
    const preview=await db.edit(session.id,body);
    assert.deepEqual((await query(c,'SELECT id,name FROM `release?edit` ORDER BY id')).rows,[['1','row one'],['2',name]]);
    const result=await db.edit(session.id,{...body,confirmed:true});
    assert.equal(result.sql,preview.sql);
    assert.deepEqual((await query(c,'SELECT id,name FROM `release?edit` ORDER BY id')).rows,[['1','row one'],['2',value]]);
    await query(c,preview.sql);
    assert.deepEqual((await query(c,'SELECT id,name FROM `release?edit` ORDER BY id')).rows,[['1','row one'],['2',value]]);
    name=value;
   }
   const text=stringify([['id','name'],['3',"CSV O'Reilly"],['4','한글\\path'],['5',"x'); DELETE FROM other_table; -- "]]);
   const result=await importCSV(db,session.id,{database:'astara_validation',table:'release?edit',mapping:['id','name'],base64:Buffer.from(text).toString('base64'),encoding:'utf8',delimiter:',',confirmed:true,mode:'atomic'});
   assert.equal(result.success,true,JSON.stringify(result));
   assert.equal(result.committedRows,3);
   assert.deepEqual((await query(c,'SELECT id,name FROM `release?edit` ORDER BY id')).rows,[['1','row one'],['2',null],['3',"CSV O'Reilly"],['4','한글\\path'],['5',"x'); DELETE FROM other_table; -- "]]);
   const selected=await query(c,'SELECT CAST(? AS DECIMAL(30,8)),CAST(? AS UNSIGNED),CAST(? AS DATE),? AS `question?mark`, ?',[ '12345678901234567890.12345678','18446744073709551615','2026-09-15',"'\\한글",Buffer.from([0,39,92,255])]);
   assert.deepEqual(selected.rows[0],['12345678901234567890.12345678','18446744073709551615','2026-09-15',"'\\한글",{binary:'00275cff'}]);
  }
 }finally{c.destroy();}
});

test('history write failure warns after successful commit without attempting rollback',async()=>{
 const statements=[];
 const db=new Database({history(){throw Error('simulated disk full');}});
 const c={query(sql,values,cb){statements.push(sql);if(typeof values==='function')cb=values;
  if(sql.startsWith('SELECT *'))cb(null,[['1','before']],[{name:'id'},{name:'name'}]);
  else if(sql.startsWith('SELECT DATABASE'))cb(null,[['test','']]);
  else cb(null,{affectedRows:1,serverStatus:2});}};
 db.sessions.set('fake',{id:'fake',connected:true,c,profile:{history:true},autocommit:true,inTransaction:false});
 db.metadata=async()=>({engine:'InnoDB',columns:[{name:'id',key:'PRI',extra:''},{name:'name',extra:''}]});
 const result=await db.edit('fake',{database:'test',table:'t',original:{id:'1',name:'before'},changes:[{column:'name',value:'after'}],confirmed:true});
 assert.equal(result.affectedRows,1);assert.match(result.warnings.join(' '),/히스토리/);
 assert.ok(statements.includes('COMMIT'));assert.ok(!statements.some(s=>s.startsWith('ROLLBACK')));
 assert.equal(db.get('fake').busy,false);
});
