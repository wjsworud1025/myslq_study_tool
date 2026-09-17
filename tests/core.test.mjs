import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  splitSQL,
  maskSQL,
  executionRange,
  risks,
  quoteId,
} from "../shared/sql.mjs";
import { helpAt } from "../shared/help.mjs";
import { parseCSV, validateCSV, exportCSV } from "../server/csv.mjs";
import { compareDecimal } from "../shared/values.mjs";
import { serializeSQL } from "../shared/sql.mjs";
test("decimal sorting preserves signed fractional and 64-bit precision", () => {
  assert.ok(compareDecimal("1.2", "1.10") > 0);
  assert.ok(compareDecimal("9223372036854775806", "9223372036854775807") < 0);
  assert.ok(compareDecimal("-1.2", "-1.10") < 0);
  assert.equal(compareDecimal("1e-3", "0.001"), 0);
  assert.ok(compareDecimal("0", "0.0001") < 0);
});
test("selected stored program survives client transport without splitting its body", () => {
  const items = splitSQL(
    "DELIMITER $$\nCREATE PROCEDURE p() BEGIN SELECT 1; SELECT 2; END$$",
  );
  assert.deepEqual(
    splitSQL(serializeSQL(items)).map((s) => s.sql),
    items.map((s) => s.sql),
  );
});
test("MySQL strings, comments, backticks and escaped quotes do not split statements", () => {
  const list = splitSQL(
    "SELECT 'a; b', 'it\\'s; ok', `한;글`; -- ; ignored\n# comment ;\n SELECT 2 /* ; */;",
  );
  assert.equal(list.length, 2);
  assert.match(list[0].sql, /a; b/);
});
test("DELIMITER stored procedure script preserves body and ignores delimiter commands", () => {
  const list = splitSQL(
    "DELIMITER $$\nCREATE PROCEDURE demo()\nBEGIN\nSELECT 1; SELECT '$$';\nEND$$\nDELIMITER ;\nCALL demo();",
  );
  assert.equal(list.length, 2);
  assert.match(list[0].sql, /SELECT 1;/);
  assert.equal(list[1].sql, "CALL demo()");
});
test("cursor and selected ranges execute exactly the intended statement", () => {
  const source = "SELECT 1;\nSELECT 2;\nSELECT 3;";
  assert.equal(executionRange(source, 12, 12)[0].sql, "SELECT 2");
  assert.deepEqual(
    executionRange(source, 10, 28).map((s) => s.sql),
    ["SELECT 2", "SELECT 3"],
  );
  assert.equal(executionRange(source, 0, 0, "all").length, 3);
});
test("SQL mode NO_BACKSLASH_ESCAPES affects boundaries", () => {
  assert.equal(
    splitSQL("SELECT 'x\\'; SELECT 2;", { noBackslashEscapes: true }).length,
    2,
  );
});
test("risk analysis ignores WHERE inside strings and comments", () => {
  assert.equal(risks("DELETE FROM t /* WHERE */").length, 1);
  assert.equal(risks("UPDATE t SET x='WHERE'").length, 1);
  assert.equal(risks("TRUNCATE TABLE t").length, 1);
  assert.equal(risks("SELECT * FROM 고객").length, 0);
  assert.ok(risks("/*!80000 DROP TABLE t */").length);
});
test("help excludes SQL in strings/comments and recognizes multiword clauses", () => {
  const sql = "SELECT 'COUNT' /* COUNT */ FROM 고객 ORDER BY 고객번호";
  assert.equal(helpAt(sql, 11, maskSQL(sql)), null);
  assert.equal(helpAt(sql, 20, maskSQL(sql)), null);
  assert.equal(helpAt(sql, 36, maskSQL(sql)).key, "ORDER BY");
  assert.equal(helpAt("COUNT(*)", 2, maskSQL("COUNT(*)")).key, "COUNT");
});
test("quoted identifiers escape backticks", () =>
  assert.equal(quoteId("a`b"), "`a``b`"));
test("CSV preserves quoted newline, empty string, NULL and high precision", () => {
  const original = [
    ["한글\n둘째 줄", "", null, "9223372036854775807", "1234567890.123456789"],
  ];
  const buffer = exportCSV(
    ["문자", "빈값", "널", "정수", "소수"].map((name) => ({ name })),
    original,
  );
  const parsed = parseCSV(buffer.toString("base64"));
  assert.deepEqual(parsed.rows[0], [
    "한글\n둘째 줄",
    "",
    "\\N",
    "9223372036854775807",
    "1234567890.123456789",
  ]);
});
test("CP949 roundtrip and unrepresentable export rejection", () => {
  const bytes = exportCSV([{ name: "고객" }], [["서울"]], {
    encoding: "cp949",
  });
  assert.equal(parseCSV(bytes.toString("base64"), "cp949").rows[0][0], "서울");
  assert.throws(() =>
    exportCSV([{ name: "고객" }], [["😀"]], { encoding: "cp949" }),
  );
});
test("CSV validation identifies record, column and original value", () => {
  const parsed = { headers: ["x"], rows: [["abc"]] },
    columns = [{ name: "번호", type: "INT", nullable: false }];
  const r = validateCSV(parsed, columns, ["번호"]);
  assert.deepEqual(r.errors[0], {
    record: 2,
    column: "번호",
    value: "abc",
    message: "정수 형식이 아닙니다.",
  });
});
test("provided fixtures parse with expected record counts", () => {
  const expected = {
    customer: 93,
    department: 4,
    employee: 10,
    mileagegrade: 5,
    order: 830,
    orderdetail: 2130,
    product: 78,
  };
  for (const [name, count] of Object.entries(expected)) {
    const parsed = parseCSV(
      readFileSync(`fixtures/${name}_workbench.csv`).toString("base64"),
    );
    assert.equal(parsed.rows.length, count);
  }
});
