import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {EditorState} from '@codemirror/state';
import {CompletionContext} from '@codemirror/autocomplete';
import {functions,signatureParts,activeFunction} from '../shared/function-catalog.mjs';
await build({entryPoints:['src/function-completion.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile:'.local/function-completion-test.mjs'});
const {mysqlCompletion}=await import('../.local/function-completion-test.mjs');
function candidates(doc, schema={}) {
 const state=EditorState.create({doc,extensions:mysqlCompletion(schema)});
 const context=new CompletionContext(state,doc.length,true);
 return state.languageDataAt('autocomplete',doc.length).flatMap(source=>source(context)?.options || []);
}
test('official callable signatures include alternate help titles and exclude data types/statements',()=>{
 for(const n of ['ROUND','DATE_FORMAT','TIMESTAMPDIFF','SUBSTRING','IFNULL','CONCAT','NOW','IF','DATE','INSERT','REPLACE','CHAR','JSON_EXTRACT','CURRENT_DATE','UTC_TIMESTAMP','ST_NUMINTERIORRINGS']) assert.ok(functions[n],n);
 for(const n of ['VARCHAR','VARBINARY','ENUM','CREATE TABLE','SELECT','ALTER TABLE'])assert.equal(functions[n],undefined,n);
 for(const f of Object.values(functions)) {assert.ok(f.description);assert.ok(f.signatures.every(s=>s.startsWith(f.name+'(')));}
});
test('real SQL completion sources contain every catalog function without duplicating ordinary functions',()=>{
 const all=candidates('SELECT ');
 for(const name of Object.keys(functions)) assert.equal(all.filter(c=>c.type==='function' && c.label.replace(/\(\)$/,'')===name).length,1,name);
 assert.ok(all.some(c=>c.label==='INSERT' && c.type!=='function'));
 assert.ok(all.some(c=>c.label==='INSERT()' && c.type==='function'));
});
test('schema candidates remain available and function candidates stay out of comments strings and qualified names',()=>{
 const all=candidates('SELECT ',{고객:['고객회사명'],books:['title']});assert.ok(all.some(c=>c.label.includes('books')));
 for(const doc of ["SELECT 'ROU",'SELECT 1 -- ROU','SELECT /* ROU','SELECT `ROU','SELECT books.'])assert.ok(!candidates(doc).some(c=>c.type==='function'),doc);
});
test('argument guide distinguishes types and nested calls while ignoring quoted commas',()=>{
 assert.equal(signatureParts('ROUND','ROUND(X,D)').find(p=>p.text==='D').kind,'number');
 const parts=signatureParts('DATE_FORMAT','DATE_FORMAT(date,format)');
 assert.equal(parts.find(p=>p.text==='date').kind,'date');assert.equal(parts.find(p=>p.text==='format').kind,'text');
 const json=signatureParts('JSON_EXTRACT','JSON_EXTRACT(json_doc,path)');assert.equal(json.find(p=>p.text==='json_doc').kind,'json');
 for(const [sql,name,index] of [["ROUND(CONCAT('a,b','c'), ",'ROUND',1],['ROUND(ABS(', 'ABS',0],['SUBSTRING(str FROM 2 FOR ', 'SUBSTRING',2],['CAST(x AS ', 'CAST',1]]) {
  const current=activeFunction(sql,sql.length);assert.equal(current.name,name);assert.equal(current.index,index);
 }
 for(const sql of ["SELECT 'ROUND('",'SELECT 1; -- ROUND(', 'SELECT db.ROUND(', 'SELECT ROUND(1)'])assert.equal(activeFunction(sql,sql.length),null);
});
