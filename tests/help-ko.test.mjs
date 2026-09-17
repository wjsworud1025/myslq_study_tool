import test from "node:test";
import assert from "node:assert/strict";
import catalog from "../shared/mysql-help.json" with { type: "json" };
import { koreanTopics } from "../shared/help-ko.mjs";
import { officialHelp } from "../shared/help-catalog.mjs";
import { help } from "../shared/help.mjs";
test("all 706 official topics have Korean learning explanations, without fallback", () => {
  assert.equal(Object.keys(catalog.entries).length, 706);
  for (const key of Object.keys(catalog.entries)) {
    const item = koreanTopics[key];
    assert.ok(item, key);
    assert.match(item.title, /[가-힣]/, key);
    assert.ok(item.description.length >= 20, key);
    assert.match(item.description, /[가-힣]/, key);
    assert.doesNotMatch(
      item.description,
      /\b(Returns|Syntax:|This function|This statement)\b/,
      key,
    );
  }
});
test("all visible descriptions and cautions are Korean; original text remains a separate reference", () => {
  assert.equal(Object.keys(help).length, 1410);
  for (const [key, item] of Object.entries(help)) {
    assert.match(item.description, /[가-힣]/, key);
    assert.match(item.caution, /[가-힣]/, key);
    assert.equal(item.fullText, undefined, key);
  }
  for (const [key, item] of Object.entries(catalog.entries))
    assert.equal(
      officialHelp[key].originalText,
      item.description.replace(/\nURL: [^\n]+\n?/g, "").trim(),
      key,
    );
});
test("important beginner distinctions survive the adaptation", () => {
  assert.match(koreanTopics.LENGTH.description, /바이트/);
  assert.match(koreanTopics.CHAR_LENGTH.description, /문자 수/);
  assert.match(koreanTopics.TIMESTAMPDIFF.description, /두 번째.*첫 번째/);
  assert.match(koreanTopics.DATEDIFF.description, /첫 번째.*두 번째/);
  assert.match(koreanTopics.TRUNCATE.description, /반올림 없이/);
  assert.match(koreanTopics["TRUNCATE TABLE"].description, /모든 행/);
  assert.match(koreanTopics["ST_SRID"].description, /변환되지는/);
  assert.match(koreanTopics.MERGE.description, /저장 엔진/);
  assert.match(koreanTopics["INTERNAL_TABLE_ROWS"].description, /내부 함수/);
});
test("SQL syntax, examples and source links are retained for official translated entries", () => {
  for (const key of [
    "DATE_FORMAT",
    "JSON_TABLE",
    "ST_TRANSFORM",
    "CREATE TABLE",
    "SHOW STATUS",
    "LOAD DATA",
  ]) {
    const raw = catalog.entries[key],
      item = officialHelp[key];
    assert.equal(item.source, raw.url, key);
    if (raw.example) assert.equal(item.example, raw.example, key);
  }
});
