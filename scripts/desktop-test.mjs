import { _electron as electron } from "playwright";
import { writeFileSync, mkdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import assert from "node:assert/strict";
const launchedAt=performance.now();
const app = await electron.launch({
  executablePath: resolve(
    process.argv[2] || "node_modules/electron/dist/electron.exe",
  ),
  args: [
    ...(process.argv[2] ? [] : ["."]),
    "--astara-data=" + resolve(".local/desktop-test-" + Date.now()),
  ],
  timeout: 30000,
});
const page = await app.firstWindow({ timeout: 20000 });
try {
  await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
  const startupMs=performance.now()-launchedAt;
  assert.ok((await page.title()) === "Astara DB Studio");
  const security = await app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.getLastWebPreferences(),
  );
  assert.equal(security.nodeIntegration, false);
  assert.equal(security.contextIsolation, true);
  assert.equal(security.sandbox, true);
  await page.waitForTimeout(1000);
  const memory = await app.evaluate(({ app }) =>
    app.getAppMetrics().map((p) => ({
      type: p.type,
      workingSetKB: p.memory.workingSetSize,
      privateKB: p.memory.privateBytes,
    })),
  );
  const noNode = await page.evaluate(
    () =>
      typeof window.require === "undefined" &&
      typeof window.process === "undefined",
  );
  assert.ok(noNode);
  mkdirSync(".local/native-files", { recursive: true });
  const nativePath = resolve(".local/native-files/검수.sql");
  writeFileSync(nativePath, "SELECT COUNT(*) FROM 고객;");
  await app.evaluate(({ dialog }, file) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [file],
    });
  }, nativePath);
  await page.getByRole("button", { name: "파일 열기", exact: true }).click();
  await page.getByRole("button", { name: "검수.sql", exact: true }).waitFor();
  await page.getByRole("textbox", { name: "SQL 에디터" }).click();
  await page.keyboard.press("Control+a");
  await page.keyboard.insertText("SELECT COUNT(*) FROM 주문;");
  await page.getByRole("button", { name: "저장", exact: true }).click();
  await page.waitForTimeout(300);
  assert.equal(readFileSync(nativePath, "utf8"), "SELECT COUNT(*) FROM 주문;");
  await app.evaluate(({ dialog }, root) => {
    dialog.showOpenDialog = async () => ({
      canceled: false,
      filePaths: [root],
    });
  }, resolve(".local/native-files"));
  await page
    .getByRole("button", { name: "프로젝트 열기", exact: true })
    .click();
  await page
    .locator(".project-files")
    .getByRole("button", { name: "검수.sql", exact: true })
    .waitFor();
  await page
    .locator(".project-files")
    .getByRole("button", { name: "검수.sql", exact: true })
    .click();
  await page.waitForTimeout(150);
  const rejected = await page.evaluate(async () => {
    try {
      await window.astaraFiles.readProjectFile("unregistered");
      return false;
    } catch {
      return true;
    }
  });
  assert.ok(rejected);
  mkdirSync("artifacts/screenshots", { recursive: true });
  await page.screenshot({ path: "artifacts/screenshots/06-desktop.png" });
  writeFileSync(
    "artifacts/desktop-results.json",
    JSON.stringify(
      {
        at: new Date().toISOString(),
        executable: process.argv[2] || "development-electron",
        startup: "editor reachable",
        startupMs,
        nativeFiles: {
          open: true,
          saveActualFile: true,
          projectFolder: true,
          unregisteredHandleRejected: rejected,
        },
        security: {
          nodeIntegration: false,
          contextIsolation: true,
          sandbox: true,
          rendererNodeUnavailable: noNode,
        },
        memory,
        totalWorkingSetMB:
          memory.reduce((n, p) => n + p.workingSetKB, 0) / 1024,
      },
      null,
      2,
    ),
  );
  console.log("Desktop launch, renderer isolation and memory capture passed.");
} finally {
  await app.close();
}
