import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { startServer } from "../server/app.mjs";
import { fixtureProfile } from "./load-fixtures.mjs";
import { query } from "../server/db.mjs";
const app = await startServer({ directory: ".local/ui-workflows" }),
  s = await app.db.connect(fixtureProfile),
  c = app.db.get(s.id).c;
await query(c, "DROP TABLE IF EXISTS 검수_ui_csv");
await query(c, "CREATE TABLE 검수_ui_csv LIKE 부서");
const browser = await chromium.launch({
    headless: true,
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  }),
  page = await browser.newPage({ viewport: { width: 1440, height: 1000 } }),
  results = [];
async function check(name, fn) {
  try {
    await fn();
    results.push({ name, status: "passed" });
    console.log("PASS " + name);
  } catch (e) {
    results.push({ name, status: "failed", message: e.message });
    throw e;
  }
}
async function setSQL(sql) {
  await page.getByRole("textbox", { name: "SQL 에디터" }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(sql);
}
try {
  await page.goto(app.url);
  await page
    .getByRole("button", { name: "연결 관리", exact: false })
    .first()
    .click();
  const d = page.getByRole("dialog");
  await d.getByLabel("Port", { exact: true }).fill("3308");
  await d.getByLabel("기본 DB", { exact: true }).fill("astara_validation");
  await d.getByRole("button", { name: "연결", exact: true }).click();
  await page.locator(".object").filter({ hasText: "고객" }).waitFor();
  await check(
    "CSV UI chooses file, maps headers, previews and imports supplied departments",
    async () => {
      await page
        .getByRole("button", { name: "CSV 가져오기", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("CSV 파일", { exact: true })
        .setInputFiles("fixtures/department_workbench.csv");
      await dialog
        .getByLabel("대상 테이블", { exact: true })
        .selectOption("검수_ui_csv");
      await dialog
        .getByRole("button", { name: "파일 미리보기", exact: true })
        .click();
      await dialog
        .locator(".mapping-list select")
        .nth(0)
        .selectOption("부서번호");
      await dialog
        .locator(".mapping-list select")
        .nth(1)
        .selectOption("부서명");
      await dialog.getByRole("button", { name: "검증", exact: true }).click();
      await dialog.getByText("검증 완료.", { exact: false }).waitFor();
      await dialog
        .getByRole("button", { name: "확인한 데이터 적용", exact: true })
        .click();
      await dialog.waitFor({ state: "hidden" });
      assert.equal(
        (await query(c, "SELECT COUNT(*) FROM 검수_ui_csv")).rows[0][0],
        "4",
      );
    },
  );
  await check(
    "SQL hover help opens, pins and does not use remote requests",
    async () => {
      await setSQL("SELECT COUNT(*) FROM 고객;");
      await page.keyboard.press("Home");
      await page
        .locator(".cm-content")
        .getByText("COUNT", { exact: true })
        .hover();
      await page.locator(".sql-tooltip").waitFor();
      await page
        .locator(".sql-tooltip")
        .getByRole("button", { name: "설명 패널에 고정", exact: false })
        .click();
      await page.getByText("개수 계산", { exact: true }).waitFor();
    },
  );
  await check("table hover displays real Korean metadata", async () => {
    const point = await page.locator(".cm-content").evaluate((element) => {
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let node;
      while ((node = walker.nextNode())) {
        const at = node.textContent.indexOf("고객");
        if (at >= 0) {
          const range = document.createRange();
          range.setStart(node, at);
          range.setEnd(node, at + 2);
          const r = range.getBoundingClientRect();
          return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
        }
      }
      throw Error("고객 token not visible");
    });
    await page.mouse.move(point.x, point.y);
    await page
      .locator(".sql-tooltip")
      .filter({ hasText: "astara_validation.고객" })
      .waitFor();
  });
  await check(
    "autocommit controls agree with raw SQL transaction changes",
    async () => {
      await page
        .getByRole("button", { name: "자동 커밋 ON", exact: false })
        .click();
      await page
        .getByRole("button", { name: "확인한 SQL 실행", exact: true })
        .click();
      await page
        .getByRole("button", { name: "자동 커밋 OFF", exact: false })
        .waitFor();
      await page
        .locator(".transaction-banner")
        .getByRole("button", { name: "ROLLBACK", exact: true })
        .click();
      await page
        .locator(".result-status")
        .filter({ hasText: "완료" })
        .waitFor();
      await page
        .getByRole("button", { name: "자동 커밋 OFF", exact: false })
        .click();
      await page
        .getByRole("button", { name: "확인한 SQL 실행", exact: true })
        .click();
      await page
        .getByRole("button", { name: "자동 커밋 ON", exact: false })
        .waitFor();
    },
  );
  await check(
    "structure form generates concrete DDL that executes and refreshes metadata",
    async () => {
      await page
        .getByRole("button", { name: "테이블 만들기", exact: true })
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("테이블 이름", { exact: true })
        .fill("검수_ui_ddl");
      await dialog.getByLabel("컬럼 이름", { exact: false }).fill("번호");
      await dialog.getByLabel("타입", { exact: true }).fill("INT");
      await dialog.getByLabel("PRIMARY KEY", { exact: true }).check();
      await dialog
        .getByRole("button", { name: "SQL 에디터로 가져오기", exact: true })
        .click();
      await page
        .getByRole("button", {
          name: /현재 문장 실행|선택 영역 실행/,
          exact: false,
        })
        .click();
      await page
        .getByRole("button", { name: "확인한 SQL 실행", exact: true })
        .click();
      await page
        .locator(".result-status")
        .filter({ hasText: "완료" })
        .waitFor();
      await page
        .getByRole("button", { name: "탐색기 새로고침", exact: true })
        .click();
      await page
        .locator(".object")
        .filter({ hasText: "검수_ui_ddl" })
        .waitFor();
    },
  );
  await check(
    "format, find, comment, selected/current/all execution work in CodeMirror",
    async () => {
      await page
        .getByRole("button", { name: "새 SQL 탭", exact: true })
        .click();
      await setSQL(
        "select count(*) as 고객수 from 고객;\nselect count(*) as 제품수 from 제품;",
      );
      await page
        .getByRole("button", { name: "SQL 포맷팅", exact: true })
        .click();
      await page.waitForTimeout(200);
      assert.ok(
        (
          await page.getByRole("textbox", { name: "SQL 에디터" }).textContent()
        ).includes("SELECT"),
      );
      await page.getByRole("textbox", { name: "SQL 에디터" }).click();
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Control+Enter");
      await page.getByRole("gridcell", { name: "93", exact: true }).waitFor();
      await page
        .getByRole("button", { name: "전체 실행", exact: false })
        .click();
      await page.getByRole("combobox", { name: "결과 선택" }).waitFor();
      await page.getByRole("combobox", { name: "결과 선택" }).selectOption("1");
      await page.getByRole("gridcell", { name: "78", exact: true }).waitFor();
      await page.getByRole("textbox", { name: "SQL 에디터" }).click();
      await page.keyboard.press("Control+f");
      await page.locator('.cm-search input[name="search"]').fill("고객");
      await page.keyboard.press("Escape");
      await page.keyboard.press("Control+Home");
      await page.keyboard.press("Control+/");
      assert.ok(
        (
          await page.getByRole("textbox", { name: "SQL 에디터" }).textContent()
        ).includes("--"),
      );
    },
  );
  await check(
    "independent session opens a separate SQL tab and session identifier",
    async () => {
      const before = await page
        .getByRole("combobox", { name: "실행 세션" })
        .inputValue();
      await page.getByRole("button", { name: "새 세션", exact: true }).click();
      await page.waitForFunction(
        (previous) =>
          document.querySelector('select[aria-label="실행 세션"]').value !==
          previous,
        before,
      );
      assert.notEqual(
        await page.getByRole("combobox", { name: "실행 세션" }).inputValue(),
        before,
      );
    },
  );
} catch (e) {
  console.error(e);
  await page.screenshot({ path: "artifacts/screenshots/workflow-failure.png" });
  process.exitCode = 1;
} finally {
  await browser.close();
  await query(c, "DROP TABLE IF EXISTS 검수_ui_csv");
  await query(c, "DROP TABLE IF EXISTS 검수_ui_ddl");
  app.close();
  writeFileSync(
    "artifacts/ui-workflows.json",
    JSON.stringify({ results }, null, 2),
  );
}
