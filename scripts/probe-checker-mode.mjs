import mysql from 'mysql2/promise';
import { MySQL } from '../.local/parser-test.mjs';
import { checkSQL } from '../shared/sql-checker.mjs';
const sql = "-- 2.15\nselect *\nfrom 고객\nwhere 도시 <> (도시 like '%광역시' and 도시 like '%특별시')\norder by 마일리지 desc\nlimit %3;";
const c = await mysql.createConnection({host:'127.0.0.1',port:3308,user:'root',database:'astara_validation'});
try {
 const [[row]] = await c.query('SELECT @@session.sql_mode AS mode');
 console.log(JSON.stringify({mode:row.mode,diagnostics:checkSQL(sql,row.mode,new MySQL())}));
 try { await c.query(sql); } catch(e) {console.log(e.code);}
} finally {await c.end();}
