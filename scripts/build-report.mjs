import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  readdirSync,
  statSync,
} from "node:fs";
import { createHash } from "node:crypto";
import { join, resolve } from "node:path";
import { Store } from "../server/store.mjs";
import { fixtureProfile } from "./load-fixtures.mjs";
const read = (name) => JSON.parse(readFileSync("artifacts/" + name, "utf8"));
const fixtures = read("fixtures.json"),
  integration = read("integration-results.json"),
  ui = read("ui-results.json"),
  workflows = read("ui-workflows.json"),
  desktop = read("desktop-results.json"),
  perf = read("performance.json");
let bench;
try {
  bench = read("desktop-benchmark.json");
} catch {}
const float = integration.tests.filter((t) => t.floatTextDifferences),
  floatCount = float.reduce((n, t) => n + t.floatTextDifferences, 0);
const assertions = [...integration.tests, ...ui.results, ...workflows.results];
if (assertions.some((t) => t.status !== "passed"))
  throw Error("실패한 검수 결과가 있으므로 통과 보고서를 만들지 않습니다.");
const sha = (file) =>
  createHash("sha256").update(readFileSync(file)).digest("hex");
const collect = (folder) =>
  readdirSync(folder, { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? collect(join(folder, e.name)) : [join(folder, e.name)],
  );
const releaseFiles = collect("release/win-unpacked");
writeFileSync(
  "artifacts/build-manifest.json",
  JSON.stringify(
    {
      at: new Date().toISOString(),
      version: "0.1.0",
      platform: "win32-x64",
      packageLockSha256: sha("package-lock.json"),
      applicationAsarSha256: sha("release/win-unpacked/resources/app.asar"),
      executableSha256: sha("release/win-unpacked/Astara DB Studio.exe"),
      sizeBytes: releaseFiles.reduce((n, f) => n + statSync(f).size, 0),
      files: releaseFiles.length,
    },
    null,
    2,
  ),
);
new Store(".local/desktop/workspace").profile({
  ...fixtureProfile,
  history: true,
});
mkdirSync("docs", { recursive: true });
const rows = fixtures.tables
  .map(
    (t) =>
      `| ${t.table} | ${t.rows.toLocaleString()} | ${t.file.split(/[\\/]/).at(-1)} |`,
  )
  .join("\n");
const tests = [
  ...integration.tests.filter(
    (t) => !t.name.includes("full value reconciliation"),
  ),
  ...ui.results,
  ...workflows.results,
]
  .map((t) => `| ${t.name.replaceAll("|", "/")} | 통과 |`)
  .join("\n");
const source = readFileSync("docs/VERIFICATION.template.md", "utf8");
const completeMemory = Math.max(
  desktop.totalWorkingSetMB,
  ...(bench?.samples.map((s) => s.totalWorkingSetMB) || []),
);
let result = source
  .replace("{{DATE}}", new Date().toISOString())
  .replace("{{ROWS}}", rows)
  .replace("{{FLOAT}}", String(floatCount))
  .replace("{{INPUT}}", perf.metrics.input10000Lines.p95.toFixed(1))
  .replace("{{READY}}", perf.metrics.browserEditorReady.p95.toFixed(1))
  .replace("{{MEMORY}}", completeMemory.toFixed(1))
  .replace("{{STARTUP}}", (desktop.startupMs / 1000).toFixed(2))
  .replace("{{TESTS}}", tests);
result = result.replace(
  "{{REPEATED}}",
  bench
    ? bench.samples
        .map(
          (s, i) =>
            `| 재실행 ${i + 1} | ${(s.readyMs / 1000).toFixed(2)}초 | ${s.totalWorkingSetMB.toFixed(1)}MB |`,
        )
        .join("\n")
    : "| 재실행 | 미측정 | 미측정 |",
);
writeFileSync("docs/VERIFICATION.md", result);
console.log("검수 보고서, 실행용 프로필, 배포 해시 생성 완료");
