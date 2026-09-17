import { _electron as electron } from "playwright";
import { resolve } from "node:path";
import assert from "node:assert/strict";
import { writeFileSync } from "node:fs";
const app = await electron.launch({
  executablePath: resolve(
    process.argv[2] || "node_modules/electron/dist/electron.exe",
  ),
  args: [
    ...(process.argv[2] ? [] : ["."]),
    "--astara-data=" + resolve(".local/help-search-" + Date.now()),
  ],
});
const page = await app.firstWindow();
try {
  const editor = page.getByRole("textbox", { name: "SQL 에디터" });
  await editor.waitFor();
  const original = await editor.innerText();
  const input = page.getByLabel("명령어·설명 검색", { exact: true }),
    results = page.getByLabel("도움말 검색 결과", { exact: true });
  await input.fill("selecet");
  await results
    .getByRole("button")
    .filter({ has: page.getByText("SELECT", { exact: true }) })
    .click();
  assert.equal(await page.locator(".help-panel h2").innerText(), "SELECT");
  await input.fill("roudn");
  await input.press("Enter");
  assert.equal(await page.locator(".help-panel h2").innerText(), "ROUND");
  await input.fill("반올림");
  await results
    .getByRole("button")
    .filter({ has: page.getByText("ROUND", { exact: true }) })
    .click();
  assert.equal(await page.locator(".help-panel h2").innerText(), "ROUND");
  await page.screenshot({ path: "artifacts/screenshots/help-search.png" });
  const next=await results.getByRole('button').nth(1).locator('strong').innerText();
  await input.press('ArrowDown');await input.press('Enter');
  assert.equal(await page.locator('.help-panel h2').innerText(),next);
  await input.press('ArrowUp');await input.press('Enter');
  assert.equal(await page.locator('.help-panel h2').innerText(),'ROUND');
  await input.fill("zzzzzzzzzzz");
  await page
    .getByText(
      "검색 결과가 없습니다. 더 짧은 이름이나 기능 설명으로 찾아보세요.",
    )
    .waitFor();
  await input.press("Escape");
  assert.equal(await input.inputValue(), "");
  assert.equal(await editor.innerText(), original);
  writeFileSync(
    "artifacts/help-search-desktop.json",
    JSON.stringify(
      {
        checks: [
          "typo selection",
          "Enter opens suggested term",
          "Korean meaning search",
          "no results and Escape reset",
          "SQL unchanged",
        ],
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS: help search UI, typo and Korean queries, keyboard and SQL preservation",
  );
} finally {
  await app.close();
}
