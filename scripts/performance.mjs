import { chromium } from "playwright";
import { writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { startServer } from "../server/app.mjs";
import { fixtureProfile } from "./load-fixtures.mjs";
const server = await startServer({ directory: ".local/perf-store" }),
  browser = await chromium.launch({
    headless: true,
    executablePath: "C:/Program Files/Google/Chrome/Application/chrome.exe",
  }),
  page = await browser.newPage({ viewport: { width: 1366, height: 768 } });
const percentile = (values, p) =>
  [...values].sort((a, b) => a - b)[Math.ceil(values.length * p) - 1];
const report = {
  at: new Date().toISOString(),
  environment:
    "Windows host · Chrome headless · 1366×768 · MySQL 8.0.17 loopback. Not the specified 8GB baseline PC.",
  metrics: {},
};
try {
  const loads = [];
  for (let i = 0; i < 5; i++) {
    const start = performance.now();
    await page.goto(server.url.replace("/#", "/?benchmark=" + i + "#"));
    await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
    loads.push(performance.now() - start);
  }
  report.metrics.browserEditorReady = {
    samples: loads,
    p95: percentile(loads, 0.95),
    unit: "ms",
    definition: "navigation request to visible editor, excludes desktop launch",
  };
  console.log("Navigation samples complete");
  writeFileSync(
    ".local/perf-10000.sql",
    Array.from(
      { length: 10000 },
      (_, i) =>
        "SELECT 고객번호, 마일리지 FROM 고객 WHERE 마일리지 > " + i + ";",
    ).join(String.fromCharCode(10)),
  );
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "파일 열기", exact: true }).click();
  await (await chooser).setFiles(".local/perf-10000.sql");
  await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
  await page.waitForTimeout(1000);
  console.log("10000-line file loaded");
  await page.bringToFront();
  const edit = page.getByRole("textbox", { name: "SQL 에디터" });
  await edit.click();
  await page.keyboard.press("Control+End");
  const timings = [];
  for (let i = 0; i < 30; i++) {
    const duration = await page.evaluate(async () => {
      const start = performance.now();
      document.execCommand("insertText", false, " ");
      await Promise.race([
        new Promise((resolve) => requestAnimationFrame(resolve)),
        new Promise((resolve) => setTimeout(resolve, 200)),
      ]);
      return performance.now() - start;
    });
    timings.push(duration);
  }
  report.metrics.input10000Lines = {
    p95: percentile(timings, 0.95),
    median: percentile(timings, 0.5),
    samples: timings,
    unit: "ms",
    definition:
      "in-page synthetic text insertion to next animation frame (200ms timeout); physical Korean IME not covered",
  };
  console.log("Input timing complete");
  const s = await server.db.connect(fixtureProfile);
  await server.db.metadata(s.id, "astara_validation", "고객");
  const metadata = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    await server.db.metadata(s.id, "astara_validation", "고객");
    metadata.push(performance.now() - start);
  }
  report.metrics.cachedMetadata = {
    p95: percentile(metadata, 0.95),
    unit: "ms",
    samples: metadata,
    definition: "backend cache lookup, excludes renderer",
  };
  const execute = [];
  for (let i = 0; i < 30; i++) {
    const start = performance.now();
    const job = await server.db.run(s.id, "SELECT * FROM 고객", true);
    execute.push(performance.now() - start);
    while (
      ["running", "cancelling"].includes(server.db.jobs.get(job.jobId).status)
    )
      await new Promise((r) => setTimeout(r, 5));
  }
  report.metrics.dispatch = {
    p95: percentile(execute, 0.95),
    unit: "ms",
    samples: execute,
    definition: "backend enqueue acknowledgment, excludes UI and DB completion",
  };
  report.backendMemoryMB = process.memoryUsage().rss / 1024 / 1024;
} finally {
  await browser.close();
  server.close();
  writeFileSync("artifacts/performance.json", JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report.metrics, null, 2));
}
