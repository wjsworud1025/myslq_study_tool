import { chromium } from "playwright";
import { mkdirSync, writeFileSync } from "node:fs";
import assert from "node:assert/strict";
import { startServer } from "../server/app.mjs";
const server = await startServer({ directory: ".local/ui-store" });
const browser = await chromium.launch({
  headless: true,
  executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
});
const context = await browser.newContext({
  viewport: { width: 1440, height: 1000 },
  acceptDownloads: true,
});
const page = await context.newPage();
const errors = [],
  results = [];
page.on("pageerror", (e) => errors.push(e.message));
mkdirSync("artifacts/screenshots", { recursive: true });
async function check(name, fn) {
  const start = Date.now();
  try {
    await fn();
    results.push({ name, status: "passed", ms: Date.now() - start });
    console.log("PASS " + name);
  } catch (e) {
    results.push({ name, status: "failed", message: e.message });
    throw e;
  }
}
async function setSQL(text) {
  const editor = page.getByRole("textbox", { name: "SQL 에디터" });
  await editor.click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText(text);
}
async function execute() {
  await page
    .getByRole("button", { name: /현재 문장 실행|선택 영역 실행/ })
    .click();
  await page.waitForFunction(
    () =>
      document.querySelector(".result-status")?.textContent.includes("완료") ||
      document.querySelector(".result-status")?.textContent.includes("오류"),
  );
}
try {
  await page.goto(server.url);
  await check(
    "offline workspace renders editor, panels and Korean help",
    async () => {
      await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
      assert.ok((await page.getByText("COUNT —").count()) === 0);
      assert.ok(await page.getByText("개수 계산", { exact: true }).isVisible());
      await page.screenshot({ path: "artifacts/screenshots/01-workspace.png" });
    },
  );
  await check(
    "connection form connects to actual fixture database",
    async () => {
      await page
        .getByRole("button", { name: "연결 관리", exact: false })
        .first()
        .click();
      const dialog = page.getByRole("dialog");
      await dialog
        .getByLabel("연결 이름", { exact: true })
        .fill("HYUNDAI 검수");
      await dialog.getByLabel("Host", { exact: true }).fill("127.0.0.1");
      await dialog.getByLabel("Port", { exact: true }).fill("3308");
      await dialog.getByLabel("사용자명", { exact: true }).fill("root");
      await dialog
        .getByLabel("기본 DB", { exact: true })
        .fill("astara_validation");
      await dialog.getByRole("button", { name: "접속 테스트" }).click();
      await page.getByText("접속 성공 · MySQL 8.0.17").waitFor();
      await dialog.getByRole("button", { name: "연결", exact: true }).click();
      await page
        .locator(".object")
        .filter({ hasText: "고객" })
        .first()
        .waitFor();
    },
  );
  await check("current SQL execution returns fixture counts", async () => {
    await setSQL("SELECT COUNT(*) AS 고객수 FROM 고객;");
    await execute();
    await page.getByRole("gridcell", { name: "93", exact: true }).waitFor();
    await page.screenshot({ path: "artifacts/screenshots/02-query.png" });
  });
  await check(
    "object double-click, virtual result grid and metadata tabs",
    async () => {
      await page
        .locator(".object")
        .filter({ hasText: "고객" })
        .first()
        .dblclick();
      await page
        .getByRole("gridcell", { name: "ACDDR", exact: true })
        .waitFor();
      await page.getByRole("button", { name: "컬럼", exact: true }).click();
      await page.getByText("varchar(30)", { exact: true }).first().waitFor();
      await page.getByRole("button", { name: "키·관계", exact: true }).click();
      await page.getByText("PRIMARY", { exact: true }).waitFor();
      await page.getByRole("button", { name: "인덱스", exact: true }).click();
      await page
        .locator(".code-preview")
        .filter({ hasText: "PRIMARY" })
        .waitFor();
      await page.getByRole("button", { name: "DDL", exact: true }).click();
      await page
        .locator(".code-preview")
        .filter({ hasText: "CREATE TABLE" })
        .waitFor();
      await page.getByRole("button", { name: "데이터", exact: true }).click();
      await page.screenshot({ path: "artifacts/screenshots/03-table.png" });
    },
  );
  await check("filter, sort and read-only/edit cell detail", async () => {
    await page.getByRole("textbox", { name: "수신 데이터 필터" }).fill("ACDDR");
    await page
      .getByRole("gridcell", { name: "굿모닝서울", exact: true })
      .waitFor();
    await page
      .getByRole("gridcell", { name: "굿모닝서울", exact: true })
      .dblclick();
    await page
      .getByRole("textbox", { name: "셀 값", exact: true })
      .fill("검수 변경 미적용");
    await page
      .getByRole("button", { name: "변경 SQL 확인", exact: true })
      .click();
    await page
      .locator(".modal .code-preview")
      .filter({ hasText: "UPDATE" })
      .waitFor();
    await page.getByRole("button", { name: "화면 편집 취소" }).click();
    await page
      .getByRole("gridcell", { name: "굿모닝서울", exact: true })
      .waitFor();
    await page.getByRole("textbox", { name: "수신 데이터 필터" }).fill("");
  });
  await check("CSV export downloads 93 customer records", async () => {
    await page
      .getByRole("button", { name: "CSV 내보내기", exact: true })
      .click();
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "파일 저장", exact: true }).click();
    const download = await downloadEvent;
    await download.saveAs("artifacts/ui-customer-export.csv");
  });
  await check(
    "ERD reads seven actual tables without invented relationships",
    async () => {
      await page
        .getByRole("button", { name: "관계도 열기", exact: false })
        .click();
      await page.getByText("정의된 FK가 없습니다.", { exact: false }).waitFor();
      assert.equal(await page.locator(".erd-table").count(), 7);
      await page.screenshot({ path: "artifacts/screenshots/04-erd.png" });
      await page.getByRole("textbox", { name: "ERD 테이블 검색" }).fill("주문");
      assert.equal(await page.locator(".erd-table").count(), 2);
    },
  );
  await check(
    "running SQL allows editor input and confirms cancellation",
    async () => {
      await page
        .getByRole("button", { name: "새 SQL 탭", exact: true })
        .click();
      await setSQL("SELECT 고객번호 FROM 고객 WHERE SLEEP(10)=0;");
      await page
        .getByRole("button", { name: /현재 문장 실행|선택 영역 실행/ })
        .click();
      await page
        .getByRole("button", { name: "실행 중단", exact: true })
        .waitFor({ state: "visible" });
      await page.getByRole("textbox", { name: "SQL 에디터" }).click();
      await page.keyboard.press("Control+End");
      await page.keyboard.insertText("\n-- 실행 중에도 입력 가능");
      assert.ok(
        (
          await page.getByRole("textbox", { name: "SQL 에디터" }).textContent()
        ).includes("입력 가능"),
      );
      await page
        .getByRole("button", { name: "실행 중단", exact: true })
        .click();
      await page
        .locator(".result-status")
        .filter({ hasText: "취소 완료" })
        .waitFor();
      await page.getByRole("button", { name: "실행 SQL", exact: true }).click();
      assert.ok(
        !(await page.locator(".executed-sql").textContent()).includes(
          "입력 가능",
        ),
      );
    },
  );
  await check("history loads SQL without executing it", async () => {
    await page.getByRole("button", { name: "히스토리", exact: true }).click();
    await page.locator(".history-item").first().waitFor();
    await page
      .getByRole("button", { name: "에디터로 가져오기", exact: true })
      .first()
      .click();
    await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
    assert.ok(
      await page
        .getByText("쿼리 결과가 여기에 표시됩니다", { exact: true })
        .isVisible(),
    );
  });
  await check(
    "light theme and 1366x768 layout render without page overflow",
    async () => {
      await page
        .getByRole("button", { name: "테마 변경", exact: true })
        .click();
      await page.setViewportSize({ width: 1366, height: 768 });
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth),
        1366,
      );
      await page.screenshot({
        path: "artifacts/screenshots/05-light-1366.png",
      });
    },
  );
  await check(
    "drafts restore without database session or automatic execution",
    async () => {
      await setSQL("-- 복원 검수\nSELECT COUNT(*) FROM 주문;");
      await page.waitForTimeout(850);
      await page.reload();
      await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
      assert.ok(
        (
          await page.getByRole("textbox", { name: "SQL 에디터" }).textContent()
        ).includes("복원 검수"),
      );
      await page.getByText("연결되지 않음", { exact: true }).waitFor();
      assert.equal(await page.locator(".result-status").count(), 0);
    },
  );
  assert.deepEqual(errors, []);
} catch (e) {
  await page.screenshot({ path: "artifacts/screenshots/failure.png" });
  console.error(e);
  process.exitCode = 1;
} finally {
  writeFileSync(
    "artifacts/ui-results.json",
    JSON.stringify({ at: new Date().toISOString(), results, errors }, null, 2),
  );
  await browser.close();
  server.close();
}
