import { readFileSync, writeFileSync, mkdirSync, copyFileSync } from "node:fs";
import { resolve } from "node:path";
import { createHash } from "node:crypto";
import { connection, query, Database } from "../server/db.mjs";
import { Store } from "../server/store.mjs";
import { splitSQL } from "../shared/sql.mjs";
import { mappings, importCSV } from "../server/csv.mjs";
export const fixtureProfile = {
  id: "validation",
  name: "HYUNDAI 검수 서버",
  host: "127.0.0.1",
  port: 3308,
  user: "root",
  password: "",
  database: "astara_validation",
  tag: "실습",
  history: false,
};
export async function loadFixtures() {
  mkdirSync("fixtures", { recursive: true });
  mkdirSync("artifacts", { recursive: true });
  const source = resolve("fixtures/schema-original.sql");
  const script = readFileSync(source, "utf8");
  // Validate every input before resetting the isolated schema.
  const inputs = Object.fromEntries(Object.keys(mappings).map(key => [key, readFileSync(resolve('fixtures', key + '_workbench.csv'))]));
  // The fixture reset only targets our isolated instance and fixed schema.
  const c = await connection({ ...fixtureProfile, database: undefined });
  const datadir = await query(c, "SELECT @@datadir");
  const normalize = (p) =>
    p.replaceAll("\\", "/").replace(/\/$/, "").toLowerCase();
  if (
    normalize(datadir.rows[0][0]) !== normalize(resolve(".local/mysql-data"))
  ) {
    c.destroy();
    throw Error("프로젝트 전용 검수 서버가 아니므로 초기화를 거부합니다.");
  }
  await query(c, "DROP DATABASE IF EXISTS astara_validation");
  await query(
    c,
    "CREATE DATABASE astara_validation CHARACTER SET utf8mb4 COLLATE utf8mb4_general_ci",
  );
  await query(c, "USE astara_validation");
  for (const statement of splitSQL(script)) {
    if (/^CREATE TABLE/i.test(statement.sql)) await query(c, statement.sql);
  }
  c.end();
  const db = new Database(new Store(".local/fixture-state")),
    s = await db.connect(fixtureProfile),
    report = {
      server: s.version,
      schema: "astara_validation",
      source,
      sourceSha256: createHash("sha256").update(script).digest("hex"),
      tables: [],
    };
  try {
    for (const [key, mapping] of Object.entries(mappings)) {
      const path = resolve('fixtures', key + '_workbench.csv'),
        bytes = inputs[key];
      const result = await importCSV(db, s.id, {
        database: fixtureProfile.database,
        table: mapping.table,
        mapping: mapping.columns,
        base64: bytes.toString("base64"),
        encoding: "utf8",
        delimiter: ",",
        emptyAsNull: true,
        nullToken: "\\N",
        confirmed: true,
        mode: "atomic",
      });
      if (!result.success)
        throw Error(JSON.stringify({ table: mapping.table, ...result }));
      report.tables.push({
        file: path,
        sha256: createHash("sha256").update(bytes).digest("hex"),
        table: mapping.table,
        rows: result.committedRows,
        mapping: mapping.columns,
      });
    }
    const session = db.get(s.id);
    const count = await query(
      session.c,
      "SELECT COUNT(*) FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA=?",
      [fixtureProfile.database],
    );
    report.foreignKeys = Number(count.rows[0][0]);
    report.nullPolicy =
      "검수 입력은 빈 필드와 \\N을 NULL로 명시 매핑. 원본 CSV 파일은 수정하지 않음.";
    writeFileSync("artifacts/fixtures.json", JSON.stringify(report, null, 2));
    return report;
  } finally {
    db.close();
  }
}
if (
  process.argv[1] &&
  resolve(process.argv[1]) === resolve("scripts/load-fixtures.mjs")
)
  console.log(JSON.stringify(await loadFixtures(), null, 2));
