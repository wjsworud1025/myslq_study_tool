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
    "--astara-data=" + resolve(".local/help-desktop-" + Date.now()),
  ],
});
const page = await app.firstWindow(),
  checks = [];
try {
  const editor = page.getByRole("textbox", { name: "SQL 에디터" });
  await editor.waitFor();
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await page.getByLabel("SQL 호버 도움말 자동 표시", { exact: true }).check();
  await page.getByLabel("호버 대기 시간 (ms)").fill("200");
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "저장", exact: true })
    .click();
  const popup = page.getByRole("dialog", { name: "SQL 용어 설명" });
  const sql =
    "SELECT\n title AS '도서명',\n ROUND(price * (1 - discount_rate / 100)) AS '할인가'\nFROM product\nORDER\n BY price";
  await editor.fill(sql);
  await page.keyboard.press("ArrowRight");
  async function point(line, word, end = false) {
    return page
      .locator(".cm-content .cm-line")
      .nth(line)
      .evaluate(
        (el, { word, end }) => {
          const at = el.textContent.indexOf(word) + (end ? word.length : 0);
          let left = at;
          const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
          let n;
          while ((n = walker.nextNode())) {
            if (left <= n.textContent.length) {
              const r = document.createRange();
              r.setStart(n, left);
              r.setEnd(n, left);
              const b = r.getBoundingClientRect();
              return { x: b.x, y: b.y + b.height / 2 };
            }
            left -= n.textContent.length;
          }
          throw Error("Word not found");
        },
        { word, end },
      );
  }
  async function hover(line, word, key) {
    await page.mouse.move(5, 5);
    // Wait for CodeMirror's measured layout before moving to a rendered token.
    const rendered=page.locator('.cm-content .cm-line').nth(line).getByText(word,{exact:true});
    if(await rendered.count())await rendered.hover();
    else {await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));const p=await point(line,word);await page.mouse.move(p.x+7,p.y);}
    await popup.getByText(new RegExp("^" + key + " —")).waitFor();
    console.log("hover passed", key);
  }
  for (const [line, word, key] of [
    [0, "SELECT", "SELECT"],
    [1, "AS", "AS"],
    [2, "ROUND", "ROUND"],
    [3, "FROM", "FROM"],
    [5, "BY", "ORDER BY"],
  ])
    await hover(line, word, key);
  checks.push(
    "actual hover shows SELECT, AS, ROUND, FROM and ORDER BY split across lines",
  );
  await page.mouse.move(5, 5);
  await page.getByRole("button", { name: "설정", exact: true }).click();
  await page.getByLabel("SQL 호버 도움말 자동 표시", { exact: true }).uncheck();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "저장", exact: true })
    .click();
  const a = await point(2, "ROUND"),
    b = await point(2, "ROUND", true);
  await page.mouse.move(a.x, a.y);
  await page.mouse.down();
  await page.mouse.move(b.x, b.y, { steps: 10 });
  await page.mouse.up();
  await page.mouse.move(5, 5);
  await popup.getByText("ROUND — 반올림", { exact: true }).waitFor();
  assert.equal(await editor.innerText(), sql);
  checks.push(
    "dragging ROUND opens its explanation even with hover off and pointer moved away; SQL unchanged",
  );
  await page.screenshot({ path: "artifacts/screenshots/help-selection.png" });
  await page.keyboard.press("Escape");
  await popup.waitFor({ state: "hidden" });
  await editor.focus();
  await page.keyboard.press("Control+a");
  await popup.getByLabel("선택 영역의 용어").waitFor();
  await popup.getByLabel("선택 영역의 용어").selectOption({ label: "AS" });
  await popup.getByText("AS — 별칭 지정", { exact: true }).waitFor();
  await popup.getByRole("button", { name: "설명 패널에 고정 →" }).click();
  assert.equal(await page.locator(".help-panel h2").innerText(), "AS");
  checks.push(
    "multiple selected terms can be chosen and pinned to explanation panel",
  );
  await popup.getByRole("button", { name: "용어 설명 닫기" }).click();
  await editor.fill("'ROUND SELECT FROM'");
  await page.keyboard.press("Control+a");
  await page.waitForTimeout(400);
  assert.equal(await popup.count(), 0);
  await editor.fill("-- ROUND SELECT FROM");
  await page.keyboard.press("Control+a");
  await page.waitForTimeout(400);
  assert.equal(await popup.count(), 0);
  checks.push(
    "selected strings and comments remain excluded; Escape and close work",
  );
  for (const term of [
    "DATE_FORMAT",
    "JSON_TABLE",
    "ST_TRANSFORM",
    "SHOW STATUS",
    "CREATE TABLE",
    "INTERNAL_TABLE_ROWS",
  ]) {
    await editor.fill(term);
    await page.keyboard.press("Control+a");
    await popup.locator("strong").waitFor();
    assert.ok(
      (await popup.locator("strong").innerText()).startsWith(term + " —"),
    );
    const description = await popup.locator("p").first().innerText();
    assert.match(description, /[가-힣]/);
    assert.doesNotMatch(
      description,
      /\b(Returns|This function|This statement)\b/,
    );
    const original = popup.locator("details");
    assert.equal(await original.getAttribute("open"), null);
    await popup.getByRole("button", { name: "설명 패널에 고정 →" }).click();
    assert.equal(
      await page.locator(".help-description").innerText(),
      description,
    );
    if (term === "JSON_TABLE")
      await page.screenshot({ path: "artifacts/screenshots/help-korean.png" });
    await popup.getByRole("button", { name: "용어 설명 닫기" }).click();
    assert.equal(await editor.innerText(), term);
  }
  checks.push(
    "Korean function, JSON, spatial, administration, DDL and internal explanations render in popup and panel; English reference is collapsed; SQL unchanged",
  );
  writeFileSync(
    "artifacts/help-desktop.json",
    JSON.stringify({ at: new Date().toISOString(), checks }, null, 2),
  );
  console.log(checks);
} catch (error) {
  await page.screenshot({ path: "artifacts/screenshots/help-failure.png" });
  throw error;
} finally {
  await app.close();
}
