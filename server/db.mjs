import mysql from "mysql2";
import { randomUUID } from "node:crypto";
import { performance } from "node:perf_hooks";
import {bindValues} from './sql-values.mjs';
import {
  splitSQL,
  iterateSQL,
  risks,
  quoteId,
  maskSQL,
} from "../shared/sql.mjs";
export const LIMITS = {
  rows: 20000,
  bytes: 16 * 1024 * 1024,
  statements: 100,
  jobs: 12,
};
const textTypes = new Set([
  "DECIMAL",
  "NEWDECIMAL",
  "LONGLONG",
  "LONG",
  "INT24",
  "SHORT",
  "TINY",
  "FLOAT",
  "DOUBLE",
  "DATE",
  "NEWDATE",
  "DATETIME",
  "TIMESTAMP",
  "TIME",
  "YEAR",
]);
export function config(profile) {
  return {
    host: profile.host || "127.0.0.1",
    port: Number(profile.port || 3306),
    user: profile.user || "root",
    password: profile.password || "",
    database: profile.database || undefined,
    connectTimeout: 8000,
    charset: "utf8mb4",
    multipleStatements: false,
    supportBigNumbers: true,
    bigNumberStrings: true,
    dateStrings: true,
    decimalNumbers: false,
    rowsAsArray: true,
    ssl: profile.tls
      ? {
          rejectUnauthorized: true,
          verifyIdentity: true,
          ...(profile.ca ? { ca: profile.ca } : {}),
        }
      : undefined,
    typeCast(field, next) {
      if (textTypes.has(field.type)) return field.string();
      if (field.type === "JSON") return field.string("utf8");
      const value = next();
      return Buffer.isBuffer(value) ? { binary: value.toString("hex") } : value;
    },
  };
}
export function connection(profile) {
  return new Promise((resolve, reject) => {
    const c = mysql.createConnection(config(profile));
    c.on("error", () => {});
    c.connect((e) => (e ? (c.destroy(), reject(e)) : resolve(c)));
  });
}
export const query = (c, sql, values = []) =>
  new Promise((resolve, reject) =>
    c.query(values.length ? bindValues(sql, values) : sql, (e, rows, fields) =>
      e ? reject(e) : resolve({ rows, fields }),
    ),
  );
export function dbError(error) {
  return {
    code: error.code || "ASTARA_ERROR",
    errno: error.errno,
    sqlState: error.sqlState,
    message: error.sqlMessage || error.message,
    explanation:
      error.code === "ER_PARSE_ERROR"
        ? "SQL 문법과 오류 원문의 near 구문을 확인하세요. 위치는 추정일 수 있습니다."
        : error.code === "ER_ACCESS_DENIED_ERROR"
          ? "사용자명, 비밀번호, 접속 호스트에 대한 권한을 확인하세요."
          : error.code === "ECONNREFUSED"
            ? "서버 실행 여부와 Host·Port를 확인하세요."
            : error.code === "ER_DUP_ENTRY"
              ? "기본 키 또는 UNIQUE 값이 이미 존재합니다."
              : error.code === "ER_QUERY_INTERRUPTED"
                ? "서버가 현재 문장을 중단했습니다. 트랜잭션 전체 롤백을 의미하지 않습니다."
                : "서버 원문과 실행 SQL을 함께 확인하세요.",
  };
}

export class Database {
  constructor(store) {
    this.store = store;
    this.sessions = new Map();
    this.jobs = new Map();
    this.cache = new Map();
    this.schemaRevision = 0;
  }
  async connect(profile, testOnly = false) {
    if (!testOnly && this.sessions.size >= 8)
      throw Error("실행 세션은 최대 8개입니다. 사용하지 않는 세션을 닫으세요.");
    const c = await connection(profile);
    try {
      const { rows } = await query(
        c,
        "SELECT VERSION(), CONNECTION_ID(), DATABASE(), @@session.sql_mode",
      );
      if (testOnly) {
        c.end();
        return { version: rows[0][0], tested: true };
      }
      const meta = await connection({ ...profile, database: undefined }),
        id = randomUUID();
      const session = {
        id,
        c,
        meta,
        profile: { ...profile },
        threadId: Number(rows[0][1]),
        version: rows[0][0],
        database: rows[0][2],
        sqlMode: rows[0][3],
        busy: false,
        connected: true,
        stateKnown: true,
      };
      this.sessions.set(id, session);
      c.on("error", () => {
        session.connected = false;
        session.stateKnown = false;
      });
      c.on("end", () => {
        session.connected = false;
        session.stateKnown = false;
      });
      await this.refreshState(session);
      return this.publicSession(session);
    } catch (e) {
      c.destroy();
      throw e;
    }
  }
  publicSession(s) {
    return {
      id: s.id,
      profileId: s.profile.id,
      name: s.profile.name || "MySQL",
      tag: s.profile.tag || "개발",
      threadId: s.threadId,
      version: s.version,
      database: s.database,
      sqlMode: s.sqlMode,
      autocommit: s.autocommit,
      inTransaction: s.inTransaction,
      stateKnown: s.stateKnown,
      connected: s.connected,
      busy: s.busy,
      tls: !!s.profile.tls,
    };
  }
  get(id) {
    const s = this.sessions.get(id);
    if (!s || !s.connected)
      throw Error(
        "실행 세션 연결이 끊겼습니다. 새로 연결하세요. 이전 SQL은 재실행하지 않습니다.",
      );
    return s;
  }
  async refreshState(s) {
    try {
      const { rows } = await query(s.c, "DO 0");
      s.autocommit = !!(rows.serverStatus & 2);
      s.inTransaction = !!(rows.serverStatus & 1);
      const vars = await query(s.c, "SELECT DATABASE(), @@session.sql_mode");
      s.database = vars.rows[0][0];
      s.sqlMode = vars.rows[0][1];
      s.stateKnown = true;
    } catch (error) {
      s.stateKnown = false;
      if (error.fatal || ["PROTOCOL_CONNECTION_LOST", "PROTOCOL_ENQUEUE_AFTER_FATAL_ERROR", "PROTOCOL_ENQUEUE_AFTER_QUIT", "ECONNRESET", "EPIPE"].includes(error.code)) s.connected = false;
    }
  }
  async disconnect(id) {
    const s = this.sessions.get(id);
    if (!s) return;
    if (s.busy) throw Error("실행 중인 작업을 먼저 중단하세요.");
    s.c.destroy();
    s.meta.destroy();
    s.connected = false;
    this.sessions.delete(id);
    for (const key of this.cache.keys())
      if (key.startsWith(id)) this.cache.delete(key);
  }
  async metadata(id, database, table, refresh = false) {
    const s = this.get(id),
      key = [id, database, table].join("/");
    if (!refresh && this.cache.has(key))
      return { ...this.cache.get(key), cached: true };
    let data;
    if (!database) {
      const { rows } = await query(s.meta, "SHOW DATABASES");
      data = { databases: rows.map((r) => r[0]) };
    } else if (!table) {
      const { rows } = await query(
        s.meta,
        "SELECT TABLE_NAME,TABLE_TYPE,TABLE_ROWS,TABLE_COMMENT FROM information_schema.TABLES WHERE TABLE_SCHEMA=? ORDER BY TABLE_NAME",
        [database],
      );
      const routines = await query(
        s.meta,
        "SELECT ROUTINE_NAME,ROUTINE_TYPE FROM information_schema.ROUTINES WHERE ROUTINE_SCHEMA=?",
        [database],
      );
      data = {
        tables: rows.map((r) => ({
          name: r[0],
          type: r[1],
          estimatedRows: r[2],
          comment: r[3],
        })),
        routines: routines.rows.map((r) => ({ name: r[0], type: r[1] })),
      };
    } else {
      const info = await query(
        s.meta,
        "SELECT ENGINE,TABLE_TYPE FROM information_schema.TABLES WHERE TABLE_SCHEMA=? AND TABLE_NAME=?",
        [database, table],
      );
      const cols = await query(
        s.meta,
        "SELECT COLUMN_NAME,COLUMN_TYPE,IS_NULLABLE,COLUMN_DEFAULT,COLUMN_KEY,COLUMN_COMMENT,EXTRA FROM information_schema.COLUMNS WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY ORDINAL_POSITION",
        [database, table],
      );
      const keys = await query(
        s.meta,
        "SELECT CONSTRAINT_NAME,COLUMN_NAME,REFERENCED_TABLE_NAME,REFERENCED_COLUMN_NAME,ORDINAL_POSITION FROM information_schema.KEY_COLUMN_USAGE WHERE TABLE_SCHEMA=? AND TABLE_NAME=? ORDER BY CONSTRAINT_NAME,ORDINAL_POSITION",
        [database, table],
      );
      const indexes =
        info.rows[0]?.[1] === "VIEW"
          ? { rows: [], fields: [] }
          : await query(
              s.meta,
              "SHOW INDEX FROM " + quoteId(database) + "." + quoteId(table),
            );
      const ddl = await query(
        s.meta,
        "SHOW CREATE TABLE " + quoteId(database) + "." + quoteId(table),
      );
      data = {
        engine: info.rows[0]?.[0],
        tableType: info.rows[0]?.[1],
        columns: cols.rows.map((r) => ({
          name: r[0],
          type: r[1],
          nullable: r[2] === "YES",
          default: r[3],
          key: r[4],
          comment: r[5],
          extra: r[6],
        })),
        keys: keys.rows.map((r) => ({
          name: r[0],
          column: r[1],
          referencedTable: r[2],
          referencedColumn: r[3],
          position: r[4],
        })),
        indexes: indexes.rows.map((r) =>
          Object.fromEntries(indexes.fields.map((f, i) => [f.name, r[i]])),
        ),
        ddl: ddl.rows[0][1],
      };
    }
    const result = {
      ...data,
      cached: false,
      fetchedAt: new Date().toISOString(),
    };
    this.cache.set(key, result);
    return result;
  }
  async run(id, sql, confirmed = false) {
    const s = this.get(id);
    if (s.busy)
      throw Error(
        "이 실행 세션은 사용 중입니다. 병렬 작업은 새 세션에서 실행하세요.",
      );
    const statements = splitSQL(sql, {
      noBackslashEscapes: s.sqlMode.includes("NO_BACKSLASH_ESCAPES"),
      ansiQuotes: s.sqlMode.includes("ANSI_QUOTES"),
    });
    if (!statements.length) throw Error("실행할 SQL이 없습니다.");
    if (statements.length > LIMITS.statements)
      throw Error("한 번에 최대 100문장까지 실행할 수 있습니다.");
    const warnings = statements.flatMap((x) => risks(x.sql));
    if (warnings.length && !confirmed)
      return {
        confirmationRequired: true,
        warnings: [...new Set(warnings)],
        statements,
      };
    if (
      [...this.jobs.values()].filter(
        (j) => j.status === "running" || j.status === "cancelling",
      ).length >= LIMITS.jobs
    )
      throw Error("동시 실행 결과 보관 한도입니다.");
    while (this.jobs.size >= LIMITS.jobs) {
      const old = [...this.jobs.values()].find(
        (j) => !["running", "cancelling"].includes(j.status),
      );
      if (!old) break;
      this.jobs.delete(old.id);
    }
    const job = {
      id: randomUUID(),
      sessionId: id,
      status: "running",
      sql,
      startedAt: new Date().toISOString(),
      results: [],
      statements: statements.map((x) => ({ ...x, status: "pending" })),
      warnings: [],
      bytes: 0,
      rowCount: 0,
    };
    this.jobs.set(job.id, job);
    s.busy = job.id;
    this.execute(s, job).catch((e) => {
      job.status = "unknown";
      job.error = dbError(e);
      s.busy = false;
      s.stateKnown = false;
    });
    return { jobId: job.id };
  }
  async execute(s, job) {
    const started = performance.now();
    let finalStatus;
    const mode = {
      noBackslashEscapes: s.sqlMode.includes("NO_BACKSLASH_ESCAPES"),
      ansiQuotes: s.sqlMode.includes("ANSI_QUOTES"),
    };
    let i = -1;
    for (const parsed of iterateSQL(job.sql, mode)) {
      i++;
      if (i >= LIMITS.statements) {
        finalStatus = "limited";
        job.warnings.push(
          "문장 수 상한 100개에 도달했습니다. 남은 SQL은 실행하지 않았습니다.",
        );
        break;
      }
      const statement = { ...parsed, status: "pending" };
      job.statements[i] = statement;
      if (job.cancelRequested) {
        finalStatus = "cancelled";
        break;
      }
      statement.status = "running";
      try {
        await this.stream(s, job, statement, i);
        statement.status = "success";
        {
          const warnings = await query(s.c, "SHOW WARNINGS LIMIT 100");
          job.warnings.push(
            ...warnings.rows.map((r) => `${r[0]} ${r[1]}: ${r[2]}`),
          );
        }
        await this.refreshState(s);
        mode.noBackslashEscapes = s.sqlMode.includes("NO_BACKSLASH_ESCAPES");
        mode.ansiQuotes = s.sqlMode.includes("ANSI_QUOTES");
        if (
          /^\s*(?:CREATE|ALTER|DROP|TRUNCATE|RENAME)\b/i.test(
            maskSQL(statement.sql),
          )
        ) {
          this.schemaRevision++;
          for (const key of this.cache.keys())
            if (key.startsWith(s.id)) this.cache.delete(key);
        }
        if (job.limited) {
          finalStatus = "limited";
          break;
        }
      } catch (e) {
        statement.status =
          e.code === "ER_QUERY_INTERRUPTED" ? "cancelled" : "error";
        statement.error = dbError(e);
        job.error = dbError(e);
        finalStatus =
          e.code === "ER_QUERY_INTERRUPTED"
            ? job.limited
              ? "limited"
              : "cancelled"
            : e.fatal ||
                ["PROTOCOL_CONNECTION_LOST", "ECONNRESET"].includes(e.code)
              ? "unknown"
              : "error";
        await this.refreshState(s);
        break;
      }
    }
    if (!finalStatus) {
      finalStatus = "success";
      if (job.cancelRequested)
        job.warnings.push(
          "취소 요청 후 서버가 정상 종료 응답을 반환했습니다. 취소 완료로 단정하지 않습니다. 반환 결과와 변경 상태를 확인하세요.",
        );
    }
    for (const statement of job.statements)
      if (statement.status === "pending") statement.status = "skipped";
    job.elapsedMs = Math.round((performance.now() - started) * 100) / 100;
    job.finishedAt = new Date().toISOString();
    s.busy = false;
    job.sessionSnapshot = this.publicSession(s);
    job.status = finalStatus;
    try {
      if (s.profile.history !== false)
        this.store.history({
          id: job.id,
          sql: job.sql,
          profile: s.profile.name,
          database: s.database,
          sessionId: s.id,
          at: job.startedAt,
          status: job.status,
          elapsedMs: job.elapsedMs,
          error: job.error,
        });
    } catch {
      job.warnings.push("실행은 완료됐으나 로컬 히스토리 저장에 실패했습니다.");
    }
  }
  stream(s, job, statement, statementIndex) {
    return new Promise((resolve, reject) => {
      const start = performance.now();
      let active,
        ended = false;
      const fail = (e) => {
        if (!ended) {
          ended = true;
          s.c.removeListener("error", fail);
          reject(e);
        }
      };
      s.c.once("error", fail);
      const q = s.c.query(statement.sql);
      q.on("fields", (fields) => {
        if (!fields) {
          active = undefined;
          return;
        }
        active = {
          id: job.results.length,
          statementIndex,
          sql: statement.sql,
          columns: fields.map((f) => ({
            name: f.name,
            type: f.columnType,
            table: f.orgTable,
            database: f.schema,
            originalName: f.orgName,
          })),
          rows: [],
          received: 0,
          complete: false,
          startedMs: Math.round(start),
        };
        job.results.push(active);
      });
      q.on("result", (row) => {
        if (Array.isArray(row)) {
          if (!active) return;
          active.received++;
          if (active.firstResultMs === undefined)
            active.firstResultMs = performance.now() - start;
          const bytes = Buffer.byteLength(JSON.stringify(row));
          if (job.rowCount >= LIMITS.rows || job.bytes + bytes > LIMITS.bytes) {
            if (!job.limited) {
              job.limited = true;
              job.warnings.push(
                "수신 보관 상한(20,000행 / 16MiB)에 도달해 취소를 요청했습니다. SQL은 수정하지 않았습니다.",
              );
              this.cancel(s.id, job.id).catch((e) => {
                job.warnings.push("취소 실패: " + e.message);
              });
            }
            return;
          }
          active.rows.push(row);
          job.rowCount++;
          job.bytes += bytes;
        } else if (row && row.affectedRows !== undefined) {
          job.results.push({
            id: job.results.length,
            statementIndex,
            sql: statement.sql,
            columns: [],
            rows: [],
            affectedRows: row.affectedRows,
            warningStatus: row.warningStatus,
            info: row.info,
            complete: true,
          });
        }
      });
      q.on("error", fail);
      q.on("end", () => {
        if (ended) return;
        ended = true;
        s.c.removeListener("error", fail);
        for (const r of job.results.filter(
          (r) => r.statementIndex === statementIndex,
        )) {
          r.complete = !job.limited;
          r.receiveMs = performance.now() - start;
        }
        resolve();
      });
    });
  }
  async cancel(id, jobId) {
    const s = this.get(id),
      job = this.jobs.get(jobId);
    if (!job || job.sessionId !== id)
      throw Error("일치하는 실행 작업이 없습니다.");
    if (!["running", "cancelling"].includes(job.status))
      return { status: job.status };
    job.cancelRequested = true;
    job.status = "cancelling";
    const kill = await connection({ ...s.profile, database: undefined });
    try {
      if (s.busy === jobId && ["running", "cancelling"].includes(job.status))
        await query(kill, "KILL QUERY " + Number(s.threadId));
    } finally {
      kill.end();
    }
    return { status: job.status };
  }
  job(id, offsets = []) {
    const j = this.jobs.get(id);
    if (!j) throw Error("결과 보관 기간이 끝났습니다.");
    return {
      ...j,
      results: j.results.map((r, i) => ({
        ...r,
        rows: r.rows.slice(
          Math.max(0, Number(offsets[i] || 0)),
          Math.max(0, Number(offsets[i] || 0)) + 500,
        ),
        offset: Number(offsets[i] || 0),
        storedRows: r.rows.length,
      })),
      session: this.sessions.has(j.sessionId)
        ? this.publicSession(this.sessions.get(j.sessionId))
        : {
            ...j.sessionSnapshot,
            id: j.sessionId,
            connected: false,
            stateKnown: false,
            busy: false,
          },
    };
  }
  async edit(id, { database, table, original, changes, confirmed, sourceJobId }) {
    const s = this.get(id);
    if (sourceJobId && this.jobs.get(sourceJobId)?.sessionId !== id)
      throw Error("조회 결과의 연결이 다릅니다. 현재 연결에서 새로 조회한 후 편집하세요.");
    if (s.busy) throw Error("세션 사용 중");
    const meta = await this.metadata(id, database, table, true),
      pk = meta.columns.filter((c) => c.key === "PRI");
    if (!pk.length) throw Error("행 식별용 기본 키가 없어 읽기 전용입니다.");
    if (meta.engine !== "InnoDB")
      throw Error("안전한 직접 편집은 InnoDB 테이블에서 지원합니다.");
    if (!changes.length) throw Error("변경 내용이 없습니다.");
    for (const c of changes)
      if (
        !meta.columns.some(
          (x) => x.name === c.column && !x.extra.includes("GENERATED"),
        )
      )
        throw Error("수정할 수 없는 컬럼");
    for (const change of changes)
      if (change.value !== null && typeof change.value !== "string")
        throw Error("편집 값은 문자열 또는 NULL이어야 합니다.");
    const sql =
      "UPDATE " +
      quoteId(database) +
      "." +
      quoteId(table) +
      " SET " +
      changes.map((c) => quoteId(c.column) + " = ?").join(", ") +
      " WHERE " +
      pk.map((c) => quoteId(c.name) + " <=> ?").join(" AND ");
    const values = [
      ...changes.map((c) => c.value),
      ...pk.map((c) => original[c.name]),
    ];
    if (!confirmed)
      return { sql: bindValues(sql, values), confirmationRequired: true };
    if (s.busy) throw Error("세션 사용 중");
    s.busy = "edit";
    const owned = !s.inTransaction && s.autocommit;
    const savepoint = quoteId("astara_edit_" + randomUUID().replaceAll("-", ""));
    let begun = false;
    try {
      if (owned) await query(s.c, "START TRANSACTION");
      else await query(s.c, "SAVEPOINT " + savepoint);
      begun = true;
      const locked = await query(
        s.c,
        "SELECT * FROM " +
          quoteId(database) +
          "." +
          quoteId(table) +
          " WHERE " +
          pk.map((c) => quoteId(c.name) + " <=> ?").join(" AND ") +
          " FOR UPDATE",
        pk.map((c) => original[c.name]),
      );
      if (
        locked.rows.length !== 1 ||
        locked.fields.some(
          (f, i) =>
            JSON.stringify(locked.rows[0][i]) !==
            JSON.stringify(original[f.name]),
        )
      )
        throw Error(
          "편집 충돌: 원본 행이 변경되거나 삭제되었습니다. 새로 조회하세요.",
        );
      const result = await query(s.c, sql, values);
      if (result.rows.warningStatus) {
        const warning = await query(s.c, "SHOW WARNINGS");
        throw Error("서버 값 변환 경고로 변경을 취소했습니다: " + warning.rows.map(r => r[2]).join("; "));
      }
      if (owned) {
        // A missing COMMIT acknowledgement cannot prove that the write failed.
        begun = false;
        try { await query(s.c, "COMMIT"); }
        catch (cause) {
          s.stateKnown = false;
          throw Object.assign(new Error("COMMIT 결과를 확인하지 못했습니다. 변경이 이미 반영됐을 수 있습니다. 다시 연결하여 데이터를 조회한 뒤 재시도 여부를 판단하세요. " + cause.message), {code:"ASTARA_COMMIT_UNKNOWN"});
        }
      }
      else await query(s.c, "RELEASE SAVEPOINT " + savepoint);
      begun = false;
      const warnings = [];
      if (s.profile.history !== false)
        try { this.store.history({
          id: randomUUID(),
          sql: bindValues(sql, values),
          profile: s.profile.name,
          database,
          sessionId: id,
          at: new Date().toISOString(),
          status: "success",
          elapsedMs: null,
          source: "grid-edit",
        }); } catch {
          warnings.push('DB 변경은 적용했지만 로컬 히스토리를 저장하지 못했습니다. 변경을 다시 적용하지 말고 결과를 확인하세요.');
        }
      return {
        affectedRows: result.rows.affectedRows,
        sql: bindValues(sql, values),
        warnings,
      };
    } catch (e) {
      if (begun) {
        await query(
          s.c,
          owned ? "ROLLBACK" : "ROLLBACK TO SAVEPOINT " + savepoint,
        ).then(async () => { if (!owned) await query(s.c, "RELEASE SAVEPOINT " + savepoint); }).catch(() => {});
      }
      throw e;
    } finally {
      await this.refreshState(s);
      s.busy = false;
    }
  }
  close() {
    for (const s of this.sessions.values()) {
      s.c.destroy();
      s.meta.destroy();
    }
    this.sessions.clear();
  }
}
