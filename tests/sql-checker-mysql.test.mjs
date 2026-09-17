import test from 'node:test';
import assert from 'node:assert/strict';
import mysql from 'mysql2/promise';
import { build } from 'esbuild';
import { checkSQL } from '../shared/sql-checker.mjs';
await build({ entryPoints: ['node_modules/dt-sql-parser/dist/parser/mysql/index.js'], bundle: true, platform: 'node', format: 'esm', outfile: '.local/parser-mysql-test.mjs' });
const { MySQL } = await import('../.local/parser-mysql-test.mjs');
test('read-only fixture queries agree with actual MySQL syntax results', async () => {
  const c = await mysql.createConnection({ host: '127.0.0.1', port: 3308, user: 'root', database: 'astara_validation', charset: 'utf8mb4' });
  const parser = new MySQL();
  try {
    for (const sql of [
      'SELECT 고객회사명, 담당자명 FROM 고객 ORDER BY 담당자명 LIMIT 5;',
      'SELECT 도시, COUNT(*) AS 수 FROM 고객 GROUP BY 도시 ORDER BY 수 DESC;',
      'SELECT 사원.이름, 부서.부서명 FROM 사원 LEFT JOIN 부서 ON 사원.부서번호 = 부서.부서번호;',
      'SELECT ROUND(마일리지 / 100, 2) FROM 고객 LIMIT 5;',
    ]) {
      assert.deepEqual(checkSQL(sql, '', parser), []);
      const [rows] = await c.query(sql);
      assert.ok(rows.length > 0);
    }
    const [[session]]=await c.query('SELECT @@session.sql_mode AS mode');
    for (const sql of ['SELECT * FROM 고객 WHERE 도시 LIKE );', 'SELECT 고객회사명 FROM 고객 ORDER BY;', "-- 2.15\nselect *\nfrom 고객\nwhere 도시 <> (도시 like '%광역시' and 도시 like '%특별시')\norder by 마일리지 desc\nlimit %3;"]) {
      assert.ok(checkSQL(sql, session.mode, parser).some(d=>d.severity==='error'||d.severity==='warning'&&!d.message.includes('생략')));
      await assert.rejects(c.query(sql), e => e.code === 'ER_PARSE_ERROR');
    }
  } finally { await c.end(); }
});
