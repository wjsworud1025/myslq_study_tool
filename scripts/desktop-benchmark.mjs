import { _electron as electron } from "playwright";
import { resolve } from "node:path";
import { writeFileSync } from "node:fs";
const samples = [];
for (let i = 0; i < 3; i++) {
  const start = performance.now();
  const app = await electron.launch({
    executablePath: resolve("release/win-unpacked/Astara DB Studio.exe"),
    args: [
      "--astara-data=" + resolve(".local/desktop-benchmark-" + Date.now()),
    ],
    timeout: 30000,
  });
  try {
    const page = await app.firstWindow({ timeout: 20000 });
    await page.getByRole("textbox", { name: "SQL 에디터" }).waitFor();
    const readyMs = performance.now() - start;
    await page.waitForTimeout(1000);
    const metrics = await app.evaluate(({ app }) =>
      app
        .getAppMetrics()
        .map((p) => ({
          type: p.type,
          workingSetKB: p.memory.workingSetSize,
          privateKB: p.memory.privateBytes,
        })),
    );
    samples.push({
      readyMs,
      metrics,
      totalWorkingSetMB: metrics.reduce((n, p) => n + p.workingSetKB, 0) / 1024,
    });
    console.log(JSON.stringify(samples.at(-1)));
  } finally {
    await app.close();
  }
}
writeFileSync(
  "artifacts/desktop-benchmark.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      method:
        "Three sequential launches with fresh application data folders. Playwright debugger startup included; OS file cache may remain warm.",
      samples,
    },
    null,
    2,
  ),
);
