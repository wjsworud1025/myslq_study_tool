import test from 'node:test';
import assert from 'node:assert/strict';
import {bindValues,sqlValue} from '../server/sql-values.mjs';
test('parameter templates skip identifiers, quoted text and comments and reject raw SQL objects',()=>{
 assert.equal(bindValues("SELECT ? AS `a?`, '?' AS literal /* ? */ -- ?\n, ?",["O'Reilly",null]),"SELECT 'O''Reilly' AS `a?`, '?' AS literal /* ? */ -- ?\n, NULL");
 assert.equal(sqlValue('a\\b'),"CONVERT(X'615c62' USING utf8mb4)");
 for(const value of [undefined,NaN,Infinity,{toSqlString:()=> 'DROP TABLE t'},{binary:"aa'"},['sql']])assert.throws(()=>sqlValue(value));
 assert.throws(()=>bindValues('SELECT ??',['table','value']));
 assert.throws(()=>bindValues('SELECT ?',[1,2]));
});
