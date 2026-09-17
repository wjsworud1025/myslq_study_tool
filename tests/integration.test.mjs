import test, { before, after } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdirSync, writeFileSync } from "node:fs";
import { performance } from "node:perf_hooks";
import { Database, query, connection, LIMITS } from "../server/db.mjs";
import { Store } from "../server/store.mjs";
import { importCSV, parseCSV, exportCSV } from "../server/csv.mjs";
import { fixtureProfile, loadFixtures } from "../scripts/load-fixtures.mjs";
import { help } from "../shared/help.mjs";
import { splitSQL } from '../shared/sql.mjs';
import { startServer } from "../server/app.mjs";

check("terminal status waits for session finalization even when state refresh is delayed", async () => {
  const actualRefresh = db.refreshState.bind(db);
  db.refreshState = async (session) => {
    await new Promise((resolve) => setTimeout(resolve, 80));
    return actualRefresh(session);
  };
  try {
    const { jobId } = await db.run(
      s.id,
      "SELECT missing_column FROM 고객; SELECT 1;",
      true,
    );
    await new Promise((resolve) => setTimeout(resolve, 20));
    assert.equal(db.jobs.get(jobId).status, "running");
    assert.equal(db.get(s.id).busy, jobId);
    while (["running", "cancelling"].includes(db.jobs.get(jobId).status))
      await new Promise((resolve) => setTimeout(resolve, 10));
    assert.equal(db.jobs.get(jobId).status, "error");
    assert.equal(db.get(s.id).busy, false);
    assert.equal(db.jobs.get(jobId).statements[1].status, "skipped");
  } finally {
    db.refreshState = actualRefresh;
  }
});
let db,
  s,
  other,
  fixture,
  report = [];
async function run(sql, session = s) {
  const r = await db.run(session.id, sql, true);
  assert.ok(r.jobId);
  const start = Date.now();
  while (["running", "cancelling"].includes(db.jobs.get(r.jobId).status)) {
    if (Date.now() - start > 15000) throw Error("query timeout: " + sql);
    await new Promise((r) => setTimeout(r, 10));
  }
  return db.jobs.get(r.jobId);
}
async function ok(sql, session = s) {
  const job = await run(sql, session);
  assert.equal(job.status, "success", JSON.stringify(job.error));
  return job;
}
function check(name, fn) {
  test(name, async () => {
    const start = performance.now();
    try {
      await fn();
      report.push({
        name,
        status: "passed",
        ms: +(performance.now() - start).toFixed(2),
      });
    } catch (e) {
      report.push({ name, status: "failed", message: e.message });
      throw e;
    }
  });
}
before(async () => {
  fixture = await loadFixtures();
  db = new Database(new Store(".local/integration-store"));
  s = await db.connect({ ...fixtureProfile, history: true });
  other = await db.connect({ ...fixtureProfile, history: false });
});
after(() => {
  db?.close();
  mkdirSync("artifacts", { recursive: true });
  writeFileSync(
    "artifacts/integration-results.json",
    JSON.stringify(
      { at: new Date().toISOString(), mysql: fixture?.server, tests: report },
      null,
      2,
    ),
  );
});
check(
  "provided schema: all seven tables and row counts match CSV",
  async () => {
    for (const table of fixture.tables) {
      const job = await ok("SELECT COUNT(*) FROM `" + table.table + "`");
      assert.equal(Number(job.results[0].rows[0][0]), table.rows);
    }
  },
);
check(
  "metadata: Korean columns, composite primary key, zero invented FK, cache refresh",
  async () => {
    const meta = await db.metadata(s.id, "astara_validation", "주문세부");
    assert.deepEqual(
      meta.columns.filter((c) => c.key === "PRI").map((c) => c.name),
      ["주문번호", "제품번호"],
    );
    assert.equal(meta.keys.filter((k) => k.referencedTable).length, 0);
    assert.equal(
      (await db.metadata(s.id, "astara_validation", "주문세부")).cached,
      true,
    );
    assert.equal(
      (await db.metadata(s.id, "astara_validation", "주문세부", true)).cached,
      false,
    );
  },
);
check(
  "real Korean join, grouping and execution snapshot are preserved",
  async () => {
    const sql =
      "SELECT 고객.도시, COUNT(*) AS 주문수 FROM 고객 JOIN 주문 ON 고객.고객번호 = 주문.고객번호 GROUP BY 고객.도시 ORDER BY 주문수 DESC";
    const job = await ok(sql);
    assert.ok(job.results[0].rows.length > 0);
    assert.equal(job.results[0].sql, sql);
  },
);
check(
  "autocommit OFF, shared session state and rollback match actual data",
  async () => {
    const before = (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1"))
      .results[0].rows[0][0];
    await ok("SET autocommit=0");
    await ok("UPDATE 제품 SET 재고=재고+1 WHERE 제품번호=1");
    assert.equal(db.get(s.id).autocommit, false);
    assert.equal(db.get(s.id).inTransaction, true);
    await ok("ROLLBACK");
    assert.equal(
      (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1")).results[0]
        .rows[0][0],
      before,
    );
    await ok("ROLLBACK; SET autocommit=1");
  },
);
check(
  "direct START TRANSACTION and COMMIT update server-derived state",
  async () => {
    await ok("START TRANSACTION");
    assert.equal(db.get(s.id).inTransaction, true);
    await ok("COMMIT");
    assert.equal(db.get(s.id).inTransaction, false);
  },
);
check("DDL warns and implicit commit is visible", async () => {
  const confirmation = await db.run(
    s.id,
    "CREATE TABLE 검수_ddl (id INT PRIMARY KEY)",
  );
  assert.equal(confirmation.confirmationRequired, true);
  await ok("START TRANSACTION");
  await ok("CREATE TABLE 검수_ddl (id INT PRIMARY KEY)");
  assert.equal(db.get(s.id).inTransaction, false);
  await ok(
    "ALTER TABLE 검수_ddl ADD COLUMN 설명 VARCHAR(30); CREATE INDEX 설명_idx ON 검수_ddl(설명)",
  );
  const meta = await db.metadata(s.id, "astara_validation", "검수_ddl", true);
  assert.ok(meta.ddl.includes("설명_idx"));
  await ok("DROP TABLE 검수_ddl");
});
check(
  "stored procedure script DELIMITER and multiple result sets execute",
  async () => {
    const sql =
      "DELIMITER $$\nCREATE PROCEDURE 검수_프로시저() BEGIN SELECT COUNT(*) FROM 고객; SELECT '문자;열'; END$$\nDELIMITER ;\nCALL 검수_프로시저();\nDROP PROCEDURE 검수_프로시저;";
    const job = await ok(sql);
    assert.equal(job.statements.length, 3);
    assert.ok(
      job.results.some((r) => r.rows.some((row) => row[0] === "문자;열")),
    );
  },
);
check("script stops on error and marks later SQL unexecuted", async () => {
  const job = await run(
    "SELECT COUNT(*) FROM 고객; SELECT missing FROM 고객; SELECT COUNT(*) FROM 제품;",
  );
  assert.equal(job.status, "error");
  assert.deepEqual(
    job.statements.map((s) => s.status),
    ["success", "error", "skipped"],
  );
  assert.equal(job.error.code, "ER_BAD_FIELD_ERROR");
});
check(
  "long-running query cancellation is confirmed by server; connection survives",
  async () => {
    const r = await db.run(s.id, "SELECT 고객번호 FROM 고객 WHERE SLEEP(10)=0");
    await new Promise((r) => setTimeout(r, 100));
    assert.ok(db.get(s.id).busy);
    await assert.rejects(() => db.run(s.id, "SELECT 1"), /사용 중/);
    await ok("SELECT COUNT(*) FROM 고객", other);
    await db.cancel(s.id, r.jobId);
    while (["running", "cancelling"].includes(db.jobs.get(r.jobId).status))
      await new Promise((r) => setTimeout(r, 10));
    assert.equal(db.jobs.get(r.jobId).status, "cancelled");
    assert.equal(db.jobs.get(r.jobId).error.code, "ER_QUERY_INTERRUPTED");
    await ok("SELECT 1");
  },
);
check(
  "large result is capped, streamed in pages and not mislabeled as complete",
  async () => {
    const job = await run(
      "SELECT a.주문번호, b.주문번호 FROM 주문 a CROSS JOIN 주문 b",
    );
    assert.equal(job.status, "limited");
    assert.equal(job.results[0].complete, false);
    assert.ok(job.results[0].rows.length <= LIMITS.rows);
    assert.ok(job.bytes <= LIMITS.bytes);
    const page = db.job(job.id, [0]);
    assert.equal(page.results[0].rows.length, 500);
    assert.equal(db.job(job.id, [500]).results[0].offset, 500);
    await ok("SELECT 1");
  },
);
check(
  "bigint, decimal, date, NULL, empty, binary and Korean survive rendering transport",
  async () => {
    const job = await ok(
      "SELECT CAST(9223372036854775807 AS SIGNED),CAST(1234567890.123456789 AS DECIMAL(20,9)),DATE('2020-03-12'),NULL,'',0,'한글',X'00FF'",
    );
    const row = job.results[0].rows[0];
    assert.deepEqual(row.slice(0, 7), [
      "9223372036854775807",
      "1234567890.123456789",
      "2020-03-12",
      null,
      "",
      "0",
      "한글",
    ]);
    assert.deepEqual(row[7], { binary: "00ff" });
  },
);
check(
  "safe edit previews SQL, applies with row lock, and does not mutate before approval",
  async () => {
    const data = (await ok("SELECT * FROM 제품 WHERE 제품번호=1")).results[0],
      original = Object.fromEntries(
        data.columns.map((c, i) => [c.name, data.rows[0][i]]),
      ),
      body = {
        database: "astara_validation",
        table: "제품",
        original,
        changes: [{ column: "재고", value: String(Number(original.재고) + 1) }],
      };
    const preview = await db.edit(s.id, body);
    assert.match(preview.sql, /UPDATE/);
    assert.equal(
      (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1")).results[0]
        .rows[0][0],
      original.재고,
    );
    await db.edit(s.id, { ...body, confirmed: true });
    assert.equal(
      (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1")).results[0]
        .rows[0][0],
      String(Number(original.재고) + 1),
    );
    await ok("UPDATE 제품 SET 재고=" + original.재고 + " WHERE 제품번호=1");
  },
);
check(
  "optimistic conflict detects another session edit without overwriting it",
  async () => {
    const data = (await ok("SELECT * FROM 제품 WHERE 제품번호=1")).results[0],
      original = Object.fromEntries(
        data.columns.map((c, i) => [c.name, data.rows[0][i]]),
      );
    await ok("UPDATE 제품 SET 재고=재고+2 WHERE 제품번호=1", other);
    await assert.rejects(
      () =>
        db.edit(s.id, {
          database: "astara_validation",
          table: "제품",
          original,
          changes: [{ column: "재고", value: "999" }],
          confirmed: true,
        }),
      /편집 충돌/,
    );
    assert.equal(
      (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1")).results[0]
        .rows[0][0],
      String(Number(original.재고) + 2),
    );
    await ok("UPDATE 제품 SET 재고=" + original.재고 + " WHERE 제품번호=1");
  },
);
check(
  "manual-transaction GUI edit stays uncommitted and rollback restores source",
  async () => {
    const data = (await ok("SELECT * FROM 제품 WHERE 제품번호=1")).results[0],
      original = Object.fromEntries(
        data.columns.map((c, i) => [c.name, data.rows[0][i]]),
      );
    await ok("SET autocommit=0");
    await db.edit(s.id, {
      database: "astara_validation",
      table: "제품",
      original,
      changes: [{ column: "재고", value: "999" }],
      confirmed: true,
    });
    assert.equal(db.get(s.id).inTransaction, true);
    await ok("ROLLBACK; SET autocommit=1");
    assert.equal(
      (await ok("SELECT 재고 FROM 제품 WHERE 제품번호=1")).results[0]
        .rows[0][0],
      original.재고,
    );
  },
);
check(
  "CSV roundtrip uses provided customer rows and preserves NULL and Korean",
  async () => {
    await ok("CREATE TABLE 검수_csv LIKE 고객");
    const data = (await ok("SELECT * FROM 고객 ORDER BY 고객번호")).results[0],
      bytes = exportCSV(data.columns, data.rows);
    const body = {
      database: "astara_validation",
      table: "검수_csv",
      base64: bytes.toString("base64"),
      mapping: data.columns.map((c) => c.name),
      encoding: "utf8",
      delimiter: ",",
      nullToken: "\\N",
      mode: "atomic",
    };
    const preview = await importCSV(db, s.id, body);
    assert.equal(preview.rowCount, 93);
    assert.equal(preview.errors.length, 0);
    const result = await importCSV(db, s.id, { ...body, confirmed: true });
    assert.equal(result.committedRows, 93);
    const restored = (await ok("SELECT * FROM 검수_csv ORDER BY 고객번호"))
      .results[0].rows;
    assert.deepEqual(restored, data.rows);
    await ok("DROP TABLE 검수_csv");
  },
);
check("CSV atomic duplicate failure rolls back entire import", async () => {
  await ok("CREATE TABLE 검수_csv LIKE 부서");
  const body = {
    database: "astara_validation",
    table: "검수_csv",
    base64: Buffer.from("id,name\n99,검수\n99,중복\n").toString("base64"),
    mapping: ["부서번호", "부서명"],
    mode: "atomic",
    confirmed: true,
  };
  const result = await importCSV(db, s.id, body);
  assert.equal(result.success, false);
  assert.equal(result.committedRows, 0);
  assert.equal(result.failedRecord, 3);
  assert.equal(
    (await ok("SELECT COUNT(*) FROM 검수_csv")).results[0].rows[0][0],
    "0",
  );
  await ok("DROP TABLE 검수_csv");
});
check(
  "CSV chunk mode reports exact previously committed boundary",
  async () => {
    await ok("CREATE TABLE 검수_csv (id INT PRIMARY KEY, 이름 VARCHAR(20))");
    const rows = Array.from(
      { length: 201 },
      (_, i) => `${i === 200 ? 0 : i},검수`,
    ).join("\n");
    const result = await importCSV(db, s.id, {
      database: "astara_validation",
      table: "검수_csv",
      base64: Buffer.from("id,name\n" + rows).toString("base64"),
      mapping: ["id", "이름"],
      mode: "chunks",
      confirmed: true,
    });
    assert.equal(result.success, false);
    assert.equal(result.committedRows, 200);
    assert.equal(
      (await ok("SELECT COUNT(*) FROM 검수_csv")).results[0].rows[0][0],
      "200",
    );
    await ok("DROP TABLE 검수_csv");
  },
);
check("EXPLAIN keeps MySQL raw columns and rows", async () => {
  const job = await ok("EXPLAIN SELECT * FROM 고객 WHERE 고객번호='ACDDR'");
  assert.ok(job.results[0].columns.some((c) => c.name === "type"));
  assert.ok(job.results[0].columns.some((c) => c.name === "key"));
});
check("local help query examples execute against supplied schema", async () => {
  // Only reviewed read-only fixture examples. Catalog syntax templates and
  // administration/DDL examples must never be executed by this test.
  const examples=['SELECT','WHERE','ORDER BY','GROUP BY','HAVING','LIMIT','COUNT','SUM','AVG','MIN','MAX','INNER JOIN','LEFT JOIN','DISTINCT','NULL','LIKE'];
  const before=(await query(db.get(s.id).c,'SHOW FULL TABLES')).rows;
  for (const key of examples) {
    assert.ok(help[key]?.example,key);
    assert.ok(splitSQL(help[key].example).every(statement=>/^SELECT\b/i.test(statement.sql)),key);
    await ok(help[key].example);
  }
  assert.deepEqual((await query(db.get(s.id).c,'SHOW FULL TABLES')).rows,before);
});
check("SQL mode changes and USE refresh actual session database", async () => {
  const original = db.get(s.id).sqlMode;
  await ok("SET sql_mode='NO_BACKSLASH_ESCAPES'");
  assert.equal(db.get(s.id).sqlMode, "NO_BACKSLASH_ESCAPES");
  await ok("SELECT 'x\\'; SELECT COUNT(*) FROM 고객;");
  await ok("SET sql_mode='" + original + "'");
  await ok("USE information_schema");
  assert.equal(db.get(s.id).database, "information_schema");
  await ok("USE astara_validation");
});
check(
  "history persists SQL only; profile persistence strips password",
  async () => {
    db.store.profile({ ...fixtureProfile, password: "SENTINEL_PASSWORD" });
    const state = readFileSync(db.store.path, "utf8");
    assert.ok(!state.includes("SENTINEL_PASSWORD"));
    assert.ok(db.store.history().length > 0);
    assert.ok(!("rows" in db.store.history()[0]));
  },
);
check("connection loss is unknown, never auto-replayed", async () => {
  const fresh = await db.connect(fixtureProfile);
  const job = await db.run(fresh.id, "SELECT SLEEP(10)");
  await new Promise((r) => setTimeout(r, 80));
  await query(db.get(other.id).c, "KILL CONNECTION " + fresh.threadId);
  await new Promise((r) => setTimeout(r, 100));
  assert.equal(db.jobs.get(job.jobId).status, "unknown");
  assert.equal(db.sessions.get(fresh.id).connected, false);
  await assert.rejects(() => db.run(fresh.id, "SELECT 1"), /끊겼습니다/);
});
check("loopback API requires auth and rejects cross-origin calls", async () => {
  const app = await startServer({ directory: ".local/http-test" });
  try {
    const url = app.url.split("#")[0];
    assert.equal((await fetch(url + "api/profiles")).status, 401);
    assert.equal(
      (
        await fetch(url + "api/profiles", {
          headers: { Authorization: "Bearer " + app.token },
        })
      ).status,
      200,
    );
    assert.equal(
      (
        await fetch(url + "api/profiles", {
          headers: {
            Authorization: "Bearer " + app.token,
            Origin: "https://malicious.invalid",
          },
        })
      ).status,
      403,
    );
  } finally {
    app.close();
  }
});

check("TLS requires trust and verifies the server identity", async () => {
  await assert.rejects(() =>
    db.connect({ ...fixtureProfile, tls: true }, true),
  );
  const ca = readFileSync(".local/tls/server-cert.pem", "utf8");
  const result = await db.connect({ ...fixtureProfile, tls: true, ca }, true);
  assert.equal(result.tested, true);
});
check("all provided CSV values reconcile with loaded MySQL rows", async () => {
  for (const entry of fixture.tables) {
    const file = entry.file.split(/[\\/]/).at(-1),
      parsed = parseCSV(readFileSync("fixtures/" + file).toString("base64"));
    const metadata = await db.metadata(s.id, "astara_validation", entry.table),
      pk = metadata.columns
        .filter((c) => c.key === "PRI")
        .map((c) => entry.mapping.indexOf(c.name));
    const key = (row) => pk.map((i) => row[i]).join("|"),
      expected = new Map(
        parsed.rows.map((row) => [
          key(row),
          row.map((v) => (v === "" || v === "\\N" ? null : v)),
        ]),
      );
    const actual = (
      await ok(
        "SELECT * FROM " +
          String.fromCharCode(96) +
          entry.table +
          String.fromCharCode(96),
      )
    ).results[0].rows;
    let floatTextDifferences = 0;
    for (const row of actual) {
      const source = expected.get(key(row));
      assert.ok(source);
      for (let i = 0; i < row.length; i++) {
        if (
          /^float/i.test(metadata.columns[i].type) &&
          row[i] !== null &&
          source[i] !== null
        ) {
          assert.equal(
            Math.fround(Number(row[i])),
            Math.fround(Number(source[i])),
            entry.table + " " + key(row),
          );
          if (row[i] !== source[i]) floatTextDifferences++;
        } else
          assert.equal(
            row[i],
            source[i],
            entry.table + " " + key(row) + " " + metadata.columns[i].name,
          );
      }
    }
    report.push({
      name: entry.table + " full value reconciliation",
      status: "passed",
      rows: actual.length,
      floatTextDifferences,
    });
  }
});
check(
  "cancel request with normal server response is never mislabeled cancelled",
  async () => {
    const { jobId } = await db.run(s.id, "SELECT SLEEP(10)");
    await new Promise((r) => setTimeout(r, 70));
    await db.cancel(s.id, jobId);
    while (["running", "cancelling"].includes(db.jobs.get(jobId).status))
      await new Promise((r) => setTimeout(r, 10));
    const job = db.jobs.get(jobId);
    assert.equal(job.status, "success");
    assert.ok(job.warnings.some((w) => w.includes("단정하지")));
  },
);
check(
  "no-PK results refuse direct edit and real FK is reported only after DDL",
  async () => {
    await ok("CREATE TABLE 검수_부서 AS SELECT * FROM 부서");
    await assert.rejects(
      () =>
        db.edit(s.id, {
          database: "astara_validation",
          table: "검수_부서",
          original: { 부서번호: "A1" },
          changes: [{ column: "부서명", value: "검수" }],
          confirmed: true,
        }),
      /기본 키/,
    );
    await ok("DROP TABLE 검수_부서");
    await ok(
      "CREATE TABLE 검수_관계 (id INT PRIMARY KEY, 부서번호 CHAR(2), CONSTRAINT 실제_fk FOREIGN KEY (부서번호) REFERENCES 부서(부서번호)) DEFAULT CHARSET=utf8mb4",
    );
    const metadata = await db.metadata(
      s.id,
      "astara_validation",
      "검수_관계",
      true,
    );
    assert.equal(
      metadata.keys.find((k) => k.name === "실제_fk").referencedTable,
      "부서",
    );
    await ok("DROP TABLE 검수_관계");
  },
);

check(
  "sql_mode changed inside a script alters subsequent statement boundaries",
  async () => {
    const original = db.get(s.id).sqlMode;
    const job = await ok(
      "SET sql_mode='NO_BACKSLASH_ESCAPES'; SELECT 'x\\'; SELECT COUNT(*) FROM 고객;",
    );
    assert.equal(job.statements.length, 3);
    assert.equal(job.results[2].rows[0][0], "93");
    await ok("SET sql_mode='" + original + "'");
  },
);

check(
  "view metadata and DDL remain readable without editable primary keys",
  async () => {
    await ok("CREATE VIEW 검수_뷰 AS SELECT 고객번호, 고객회사명 FROM 고객");
    const m = await db.metadata(s.id, "astara_validation", "검수_뷰");
    assert.equal(m.tableType, "VIEW");
    assert.equal(m.columns.length, 2);
    assert.ok(m.ddl.includes("VIEW"));
    assert.equal(m.indexes.length, 0);
    await ok("DROP VIEW 검수_뷰");
  },
);
check(
  "non-transactional engines are explicitly rejected for GUI editing",
  async () => {
    await ok("CREATE TABLE 검수_myisam (id INT PRIMARY KEY) ENGINE=MyISAM");
    await assert.rejects(
      () =>
        db.edit(s.id, {
          database: "astara_validation",
          table: "검수_myisam",
          original: { id: "1" },
          changes: [{ column: "id", value: "2" }],
          confirmed: true,
        }),
      /InnoDB/,
    );
    await ok("DROP TABLE 검수_myisam");
  },
);
check(
  "server conversion warnings are exposed rather than silently discarded",
  async () => {
    const original = db.get(s.id).sqlMode;
    await ok("SET sql_mode=''");
    const job = await ok("SELECT CAST('bad' AS SIGNED)");
    assert.ok(job.warnings.some((w) => w.includes("1292")));
    await ok("SET sql_mode='" + original + "'");
  },
);
