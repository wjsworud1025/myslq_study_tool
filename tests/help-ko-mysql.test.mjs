import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
test('learning distinctions match actual MySQL calculations without modifying data',async()=>{
 const c=await mysql.createConnection({host:'127.0.0.1',port:3308,user:'root',charset:'utf8mb4'});
 try {
  const [[r]]=await c.query("SELECT CHAR_LENGTH('한글') AS chars,LENGTH('한글') AS bytes,TRUNCATE(1.299,2) AS cut,ROUND(1.299,2) AS rounded,DATEDIFF('2020-01-01','2020-01-03') AS days,TIMESTAMPDIFF(DAY,'2020-01-01','2020-01-03') AS diff");
  assert.equal(r.chars,2);assert.equal(r.bytes,6);
  assert.equal(Number(r.cut),1.29);assert.equal(Number(r.rounded),1.3);
  assert.equal(r.days,-2);assert.equal(r.diff,2);
  const [rows]=await c.query('SELECT n,CUME_DIST() OVER(ORDER BY n DESC) AS fraction FROM (SELECT 1 AS n UNION ALL SELECT 1 UNION ALL SELECT 2) t ORDER BY n DESC');
  assert.equal(rows[0].fraction,1/3);assert.equal(rows[1].fraction,1);
 } finally {await c.end();}
});
