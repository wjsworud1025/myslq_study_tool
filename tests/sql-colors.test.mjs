import test from 'node:test';
import assert from 'node:assert/strict';
import {build} from 'esbuild';
import {MySQL} from '@codemirror/lang-sql';
await build({entryPoints:['src/sql-colors.ts'],bundle:true,platform:'node',format:'esm',packages:'external',outfile:'.local/sql-colors-test.mjs'});
const {semanticColors}=await import('../.local/sql-colors-test.mjs');
const marks=sql=>semanticColors(MySQL.language.parser.parse(sql),(from,to)=>sql.slice(from,to)).map(m=>({...m,text:sql.slice(m.from,m.to)}));
test('function colors distinguish calls from data types and command names',()=>{
 const sql='CREATE TABLE book (d DATE, c CHAR(10)); SELECT DATE(d), CHAR(65), CAST(c AS CHAR(10)), REPLACE(c,\'a\',\'b\') FROM book; REPLACE INTO book VALUES (NULL,\'x\');';
 assert.deepEqual(marks(sql).filter(m=>m.className==='sql-function').map(m=>m.text),['DATE','CHAR','CAST','REPLACE']);
});
test('strings comments quoted names and qualified/table identifiers never become builtin calls',()=>{
 const sql="SELECT 'ROUND(1)', `COUNT`, db.ROUND(1), price FROM COUNT; -- ROUND(2)\n/* NOW() */ CREATE TABLE ROUND(id INT); SELECT ROUND(price);";
 assert.deepEqual(marks(sql).filter(m=>m.className==='sql-function').map(m=>m.text),['ROUND']);
 assert.ok(marks(sql).filter(m=>m.className==='sql-identifier').some(m=>m.text==='COUNT'));
});
test('nested parentheses share paired colors while quoted parentheses and commas are ignored',()=>{
 const sql="SELECT ROUND(ABS(-1) + LENGTH(')('), 2); SELECT (1);";
 const brackets=marks(sql).filter(m=>m.className.startsWith('sql-bracket'));
 assert.deepEqual(brackets.map(m=>m.className.at(-1)),['0','1','1','1','1','0','0','0']);
});
