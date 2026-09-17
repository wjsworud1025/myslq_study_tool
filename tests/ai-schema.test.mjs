import test,{before,after} from 'node:test';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {Database,connection,query} from '../server/db.mjs';
import {Store} from '../server/store.mjs';
import {createSchemaService,suggestTables} from '../server/ai-schema.mjs';
import {fixtureProfile} from '../scripts/load-fixtures.mjs';
let c,db,s,service;
const database='astara_ai_schema_'+Date.now();
const input=()=>({sessionId:s.id,database,sql:'SELECT * FROM `검수자식`'});
before(async()=>{
 c=await connection({...fixtureProfile,database:undefined});
 const {rows}=await query(c,'SELECT @@datadir');
 const normalize=p=>p.replaceAll('\\','/').replace(/\/$/,'').toLowerCase();
 assert.equal(normalize(rows[0][0]),normalize(resolve('.local/mysql-data')));
 await query(c,`CREATE DATABASE ${database} CHARACTER SET utf8mb4`);
 await query(c,`CREATE TABLE ${database}.검수부모 (a INT,b INT,비공개 VARCHAR(80) DEFAULT 'DEFAULT_SECRET_DO_NOT_SEND' COMMENT 'COMMENT_SECRET_DO_NOT_SEND',PRIMARY KEY(a,b))`);
 await query(c,`CREATE TABLE ${database}.검수자식 (id INT PRIMARY KEY,a INT,b INT,CONSTRAINT fk_pair FOREIGN KEY(a,b) REFERENCES ${database}.검수부모(a,b),INDEX idx_ab(a,b))`);
 await query(c,`INSERT INTO ${database}.검수부모 VALUES (1,2,'ROW_SECRET_DO_NOT_SEND')`);
 db=new Database(new Store('.local/ai-schema-store-'+Date.now()));s=await db.connect({...fixtureProfile,database});service=createSchemaService(db);
});
after(async()=>{db?.close();if(c){await query(c,`DROP DATABASE IF EXISTS ${database}`);c.destroy();}});
test('suggests real FK neighbors; ignores literals and comments',async()=>{
 const listed=await service.list(input());assert.deepEqual(new Set(listed.suggested),new Set(['검수자식','검수부모']));
 assert.deepEqual(suggestTables("SELECT '검수부모' -- 검수자식",listed.tables,database,[]),[]);
 assert.deepEqual(suggestTables('SELECT * FROM another_db.검수부모',listed.tables,database,[]),[]);
});
test('safe structure preserves composite keys and index order without row/default/comment data',async()=>{
 const result=await service.preview({...input(),tables:['검수자식','검수부모']});
 const serialized=JSON.stringify(result.context);assert.ok(!/SECRET_DO_NOT_SEND|COLUMN_DEFAULT|Cardinality|estimatedRows/.test(serialized));
 const parent=result.context.tables.find(t=>t.name==='검수부모');assert.deepEqual(parent.keys.map(k=>[k.column,k.position]),[['a',1],['b',2]]);
 const child=result.context.tables.find(t=>t.name==='검수자식');assert.deepEqual(child.indexes.filter(i=>i.name==='idx_ab').map(i=>i.column),['a','b']);
 assert.deepEqual(result.context.foreignKeys.map(k=>[k.column,k.referencedColumn,k.position]),[['a','a',1],['b','b',2]]);
 assert.deepEqual(service.resolve({...input(),schemaToken:result.token}),result.context);
});
test('forged token, wrong DB and disconnected session cannot attach context',async()=>{
 assert.throws(()=>service.resolve({...input(),schemaToken:'forged'}),/만료/);
 const result=await service.preview({...input(),tables:['검수부모']});
 assert.throws(()=>service.resolve({...input(),database:'mysql',schemaToken:result.token}),/변경/);
 const other=await db.connect({...fixtureProfile,database});
 assert.throws(()=>service.resolve({...input(),sessionId:other.id,schemaToken:result.token}),/만료/);
 const otherInput={sessionId:other.id,database,tables:['검수부모']};
 const otherSnapshot=await service.preview(otherInput);
 await db.disconnect(other.id);
 assert.throws(()=>service.resolve({...otherInput,schemaToken:otherSnapshot.token}));
});
test('app DDL invalidates snapshots and cached structure',async()=>{
 const before=await service.preview({...input(),tables:['검수부모']});
 const {jobId}=await db.run(s.id,'ALTER TABLE 검수부모 ADD COLUMN 새칼럼 INT',true);
 while(['running','cancelling'].includes(db.jobs.get(jobId).status))await new Promise(r=>setTimeout(r,10));
 assert.equal(db.jobs.get(jobId).status,'success');
 assert.throws(()=>service.resolve({...input(),schemaToken:before.token}),/변경/);
 const updated=await service.preview({...input(),tables:['검수부모']});assert.ok(updated.context.tables[0].columns.some(c=>c.name==='새칼럼'));
});
test('manual refresh detects external DDL; table limits reject instead of truncating',async()=>{
 await query(c,`ALTER TABLE ${database}.검수부모 ADD COLUMN 외부변경 INT`);
 await service.list({...input(),refresh:true});
 const updated=await service.preview({...input(),tables:['검수부모']});assert.ok(updated.context.tables[0].columns.some(c=>c.name==='외부변경'));
 await assert.rejects(service.preview({...input(),tables:Array(21).fill('검수부모')}),/1~20/);
 await assert.rejects(service.preview({...input(),tables:['missing']}),/찾을 수 없습니다/);
});
test('metadata-only queries and snapshot expiry enforce the context boundary',async()=>{
 const meta=db.get(s.id).meta,original=meta.query.bind(meta),observed=[];
 meta.query=(sql,params,callback)=>{observed.push(sql);return original(sql,params,callback);};
 let snapshot;
 try{snapshot=await service.preview({...input(),tables:['검수부모'],refresh:true});}finally{meta.query=original;}
 assert.ok(observed.length>=5);
 assert.ok(observed.every(sql=>/^SELECT .+ FROM information_schema\./i.test(sql)));
 assert.ok(observed.every(sql=>!/COLUMN_DEFAULT|COLUMN_COMMENT|TABLE_COMMENT|TABLE_ROWS|CARDINALITY|SHOW CREATE|SELECT \*/i.test(sql)));
 const now=Date.now;
 try{Date.now=()=>now()+300001;assert.throws(()=>service.resolve({...input(),schemaToken:snapshot.token}),/만료/);}finally{Date.now=now;}
});
