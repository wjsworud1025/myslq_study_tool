import test from "node:test";
import assert from "node:assert/strict";
import { help, helpAt, helpSelection, helpMask } from "../shared/help.mjs";
import catalog from "../shared/mysql-help.json" with { type: "json" };
test("every official topic and keyword has an entry", () => {
  for (const key of [
    ...Object.keys(catalog.entries),
    ...Object.keys(catalog.aliases),
    ...Object.keys(catalog.lexical),
  ])
    assert.ok(help[key], key);
});
test("selection resolves partial terms, multiword ranges and unique multiple terms", () => {
  assert.deepEqual(
    helpSelection("ROUND(price)", 1, 4).map((h) => h.key),
    ["ROUND"],
  );
  assert.deepEqual(
    helpSelection("ORDER\n BY price", 0, 9).map((h) => h.key),
    ["ORDER BY"],
  );
  assert.deepEqual(
    helpSelection("SELECT ROUND(x) AS y, ROUND(z) FROM t", 0, 38).map(
      (h) => h.key,
    ),
    ["SELECT", "ROUND", "AS", "FROM"],
  );
  assert.deepEqual(helpSelection("SELECT 1", 0, 0), []);
});
test("quoted text, unfinished strings, comments, identifiers and variables do not trigger", () => {
  for (const text of [
    "'ROUND'",
    '"SELECT"',
    "`FROM`",
    "'unfinished ROUND",
    "/* SELECT",
    "-- ROUND\n",
    "# SELECT",
    "t.ROUND",
    "@SELECT",
    "myROUNDcolumn",
  ])
    assert.deepEqual(helpSelection(text, 0, text.length), [], text);
  const text = "ORDER /* ROUND */ BY x";
  assert.equal(helpAt(text, text.indexOf("BY"))?.key, "ORDER BY");
  assert.equal(helpAt(text, text.indexOf("ROUND")), null);
  assert.deepEqual(
    helpSelection(text, text.indexOf("ROUND"), text.indexOf("ROUND") + 5),
    [],
  );
});
test("operators use longest match without confusing numbers or quoted contents", () => {
  for (const op of ["*", "/", "+", "-", ">=", "<=>", "->>"])
    assert.equal(helpAt(`price${op}100`, 5)?.key, op);
  assert.equal(helpAt("ROUNDING(1)", 2), null);
  assert.equal(helpAt("select 1", 2)?.key, "SELECT");
});
test("NO_BACKSLASH_ESCAPES is honored without changing execution parsing", () => {
  const text = "'x\\' ROUND(1)";
  assert.equal(helpAt(text, text.indexOf("ROUND")), null);
  assert.equal(
    helpAt(
      text,
      text.indexOf("ROUND"),
      helpMask(text, { noBackslashEscapes: true }),
    )?.key,
    "ROUND",
  );
});
test("reported query terms and multiline clauses resolve at actual document positions", () => {
  const sql =
    "SELECT\n title AS '도서명',\n ROUND(price * (1 - discount_rate / 100)) AS '할인가'\nFROM product\nORDER\n BY price";
  for (const key of ["SELECT", "AS", "ROUND", "FROM"])
    assert.equal(helpAt(sql, sql.indexOf(key) + 1)?.key, key);
  assert.equal(helpAt(sql, sql.indexOf("BY") + 1)?.key, "ORDER BY");
});
