import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { build } from 'esbuild';
import { checkSQL } from '../shared/sql-checker.mjs';
await build({ entryPoints: ['node_modules/dt-sql-parser/dist/parser/mysql/index.js'], bundle: true, platform: 'node', format: 'esm', outfile: '.local/parser-test.mjs' });
const { MySQL } = await import('../.local/parser-test.mjs');
const parser = new MySQL();
const check = (s, mode = '') => checkSQL(s, mode, parser);

test('provided schema and representative valid MySQL produce no findings', () => {
  for (const sql of [readFileSync('fixtures/schema-original.sql', 'utf8'),
    'SELECT 고객회사명, 담당자명 FROM 고객 ORDER BY 담당자명;',
    "SELECT 고객회사명 FROM 고객 WHERE 담당자직위 IN ('대표 이사', '영업 과장') LIMIT 10;",
    'SELECT 도시, COUNT(*) FROM 고객 GROUP\nBY 도시 HAVING COUNT(*) > 1 ORDER\nBY 도시;',
    'SELECT 사원.이름, 부서.부서명 FROM 사원 LEFT JOIN 부서 ON 사원.부서번호 = 부서.부서번호;',
    'WITH a AS (SELECT 1 AS n) SELECT n, ROW_NUMBER() OVER (ORDER BY n) FROM a;',
    'DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; END$$\nDELIMITER ;\nSELECT 1;',
    "SELECT 'a;--b', `고객회사명` FROM `고객`; # ignored\nSELECT ROUND(1.5, 0);",
    'UPDATE 고객 SET 마일리지 = 마일리지 + 1 WHERE 고객번호 = 1;',
    'INSERT INTO 고객 (고객번호) VALUES (1); DELETE FROM 고객 WHERE 고객번호 = 1;',
  ]) assert.deepEqual(check(sql), [], sql.slice(0, 120));
});
test('syntax errors point at actual token with Korean, emoji, CRLF and statement offsets', () => {
  for (const sql of [
    'SELECT * FROM 고객 WHERE (도시 LIKE ) ORDER BY 마일리지 DESC;',
    "SELECT '😀', 고객회사명 FROM 고객 WHERE 도시 LIKE );",
    "SELECT 1;\r\n-- 한글 😀\r\nSELECT 고객회사명\r\nFROM 고객 WHERE 도시 LIKE );",
  ]) {
    const [d] = check(sql);
    assert.equal(d.severity, 'error');
    assert.equal(sql.slice(d.from, d.to), ')');
  }
});
test('independent statements checked and only first cascade shown per statement', () => {
  const d = check('SELECT * FROM 고객 WHERE LIKE ); SELECT 1; SELECT * FORM 고객;');
  assert.equal(d.length, 2);
});
test('incomplete text, special modes and size limits are warnings; correction clears', () => {
  assert.equal(check('SELECT * FROM')[0].severity, 'warning');
  assert.equal(check("SELECT 'abc")[0].severity, 'warning');
  assert.equal(check('/* unfinished')[0].severity, 'warning');
  assert.equal(check('SELECT 1', 'ANSI_QUOTES')[0].severity, 'warning');
  assert.equal(check('SELECT 1;'.repeat(13000))[0].severity, 'warning');
  assert.deepEqual(check('SELECT * FROM 고객;'), []);
  assert.deepEqual(check(''), []);
});
test('mysql2 default IGNORE_SPACE must not disable syntax checks', () => {
  const sql = "-- 2.15\nselect *\nfrom 고객\nwhere 도시 <> (도시 like '%광역시' and 도시 like '%특별시')\norder by 마일리지 desc\nlimit %3;";
  assert.ok(check(sql, 'IGNORE_SPACE,STRICT_TRANS_TABLES').some(d => d.severity === 'error'));
  assert.deepEqual(check('SELECT COUNT (*) FROM 고객;', 'IGNORE_SPACE'), []);
});
