import test from "node:test";
import assert from "node:assert/strict";
import { searchHelp } from "../shared/help-search.mjs";
test("exact names, case, spaces and underscore variations", () => {
  for (const [q, k] of [
    ["select", "SELECT"],
    ["date format", "DATE_FORMAT"],
    ["ORDER\nBY", "ORDER BY"],
  ])
    assert.equal(searchHelp(q)[0].key, k);
});
test("insertion deletion substitution and adjacent transposition suggest intended commands", () => {
  for (const q of ["selecet", "selct", "selexct", "seletc"])
    assert.ok(
      searchHelp(q).some((r) => r.key === "SELECT"),
      q,
    );
  assert.ok(searchHelp("roudn").some((r) => r.key === "ROUND"));
});
test("Korean meaning and partial names work; blank and unrelated text are empty", () => {
  assert.ok(searchHelp("반올림").some((r) => r.key === "ROUND"));
  assert.ok(searchHelp("문자 수").some((r) => r.key === "CHAR_LENGTH"));
  assert.ok(searchHelp("json").some((r) => r.key.startsWith("JSON")));
  assert.deepEqual(searchHelp(""), []);
  assert.deepEqual(searchHelp("zzzzzzzzzzz"), []);
});
test("Korean spacing does not prevent meaning lookup", () => {
  assert.ok(searchHelp("글자수").some((r) => r.key === "CHAR_LENGTH"));
});
