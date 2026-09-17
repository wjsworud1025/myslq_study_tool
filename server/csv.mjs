import { parse } from "csv-parse/sync";
import { stringify } from "csv-stringify/sync";
import iconv from "iconv-lite";
import { quoteId } from "../shared/sql.mjs";
import { query, dbError } from "./db.mjs";
export { mappings } from "../shared/fixtures.mjs";
export function parseCSV(base64, encoding = "utf8", delimiter = ",") {
  if (!["utf8", "utf-8", "cp949"].includes(encoding))
    throw Error("지원 인코딩: UTF-8, CP949");
  if (![",", ";", "\t", "|"].includes(delimiter))
    throw Error("지원하지 않는 구분자");
  const buffer = Buffer.from(base64, "base64");
  if (buffer.length > 8 * 1024 * 1024)
    throw Error("CSV 파일은 최대 8MiB입니다.");
  const text = iconv.decode(buffer, encoding);
  if (text.includes("\uFFFD"))
    throw Error("인코딩을 확인하세요. 해석하지 못한 문자가 있습니다.");
  const records = parse(text, {
    bom: true,
    delimiter,
    skip_empty_lines: true,
    relax_column_count: false,
    max_record_size: 1024 * 1024,
  });
  if (records.length < 2) throw Error("헤더와 데이터 행이 필요합니다.");
  if (records.length > 50001) throw Error("CSV는 최대 50,000레코드입니다.");
  const headers = records.shift();
  if (new Set(headers).size !== headers.length)
    throw Error("CSV 헤더가 중복되었습니다.");
  return { headers, rows: records };
}
export function validateCSV(
  parsed,
  columns,
  mapping,
  { nullToken = "\\N", emptyAsNull = false } = {},
) {
  if (
    mapping.length !== parsed.headers.length ||
    new Set(mapping.filter(Boolean)).size !== mapping.filter(Boolean).length
  )
    throw Error("컬럼 매핑의 개수 또는 중복을 확인하세요.");
  const mapped = mapping.map((name) => columns.find((c) => c.name === name));
  if (mapped.some((c, i) => mapping[i] && !c))
    throw Error("대상 테이블에 없는 컬럼입니다.");
  const errors = [],
    rows = [];
  parsed.rows.forEach((row, index) => {
    const out = [];
    mapped.forEach((column, i) => {
      if (!column) return;
      const raw = row[i],
        value = raw === nullToken || (emptyAsNull && raw === "") ? null : raw;
      let message;
      if (
        value === null &&
        !column.nullable &&
        !column.extra?.includes("auto_increment")
      )
        message = "NULL을 허용하지 않는 컬럼";
      else if (value !== null) {
        if (
          /^(tinyint|smallint|mediumint|int|bigint)/i.test(column.type) &&
          !/^[-+]?\d+$/.test(value)
        )
          message = "정수 형식이 아닙니다.";
        if (
          /^(decimal|float|double)/i.test(column.type) &&
          !/^[-+]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(value)
        )
          message = "숫자 형식이 아닙니다.";
        if (/^date$/i.test(column.type) && !/^\d{4}-\d{2}-\d{2}$/.test(value))
          message = "날짜는 YYYY-MM-DD 형식이어야 합니다.";
      }
      if (message && errors.length < 100)
        errors.push({
          record: index + 2,
          column: column.name,
          value: raw,
          message,
        });
      out.push(value);
    });
    rows.push(out);
  });
  return { rows, columns: mapping.filter(Boolean), errors };
}
export async function importCSV(db, id, body) {
  const session = db.get(id);
  if (session.busy) throw Error("세션 사용 중");
  const parsed = parseCSV(body.base64, body.encoding, body.delimiter),
    meta = await db.metadata(id, body.database, body.table, true);
  if (meta.engine !== "InnoDB")
    throw Error(
      "원자적 반영을 위해 CSV 가져오기는 InnoDB 테이블에서 지원합니다.",
    );
  const validated = validateCSV(parsed, meta.columns, body.mapping, body);
  const sql =
    "INSERT INTO " +
    quoteId(body.database) +
    "." +
    quoteId(body.table) +
    " (" +
    validated.columns.map(quoteId).join(", ") +
    ") VALUES (" +
    validated.columns.map(() => "?").join(", ") +
    ")";
  if (!body.confirmed || validated.errors.length)
    return {
      preview: true,
      headers: parsed.headers,
      rowCount: validated.rows.length,
      sample: validated.rows.slice(0, 8),
      columns: validated.columns,
      errors: validated.errors,
      warnings: meta.columns
        .filter(
          (c) =>
            validated.columns.includes(c.name) &&
            /^(float|double)/i.test(c.type),
        )
        .map(
          (c) =>
            c.name +
            "은 " +
            c.type +
            " 근사 수치형입니다. CSV의 소수 문자열과 서버 반환 문자열이 다를 수 있습니다.",
        ),
      sql,
    };
  if (session.inTransaction || !session.stateKnown)
    throw Error(
      "CSV 가져오기 전 현재 트랜잭션을 완료하고 세션 상태를 확인하세요.",
    );
  if (session.busy) throw Error("세션 사용 중");
  session.busy = "csv";
  let committed = 0,
    processed = 0,
    chunk = body.mode === "chunks" ? 200 : validated.rows.length;
  try {
    for (let from = 0; from < validated.rows.length; from += chunk) {
      let committing = false;
      try {
        processed = from;
        await query(session.c, "START TRANSACTION");
        for (
          let i = from;
          i < Math.min(from + chunk, validated.rows.length);
          i++
        ) {
          processed = i;
          const result = await query(session.c, sql, validated.rows[i]);
          if (result.rows.warningStatus) {
            const warning = await query(session.c, "SHOW WARNINGS");
            throw Error(
              "서버 값 변환 경고: " + warning.rows.map((r) => r[2]).join("; "),
            );
          }
        }
        committing = true;
        await query(session.c, "COMMIT");
        committed = Math.min(from + chunk, validated.rows.length);
      } catch (error) {
        if (!committing) await query(session.c, "ROLLBACK").catch(() => {});
        return {
          success: false,
          outcome: committing ? "unknown" : "failed",
          committedRows: committed,
          uncertainRecords: committing ? {from:from + 2, to:Math.min(from + chunk, validated.rows.length) + 1} : undefined,
          failedRecord: committing ? undefined : processed + 2,
          error: dbError(error),
        };
      }
    }
    return { success: true, committedRows: committed };
  } finally {
    await db.refreshState(session);
    session.busy = false;
    for (const key of db.cache.keys())
      if (key.startsWith(id)) db.cache.delete(key);
  }
}
export function exportCSV(
  columns,
  rows,
  { encoding = "utf8", nullToken = "\\N", spreadsheetSafe = false } = {},
) {
  const values = rows.map((row) =>
    row.map((v) =>
      v === null
        ? nullToken
        : typeof v === "object"
          ? "0x" + v.binary
          : spreadsheetSafe && /^[=+\-@\t\r]/.test(String(v))
            ? "'" + v
            : v,
    ),
  );
  const text = stringify([columns.map((c) => c.name), ...values], {
    bom: encoding === "utf8",
    record_delimiter: "windows",
  });
  if (!["utf8", "cp949"].includes(encoding))
    throw Error("지원하지 않는 인코딩");
  const buffer = iconv.encode(text, encoding);
  if (encoding === "cp949" && iconv.decode(buffer, encoding) !== text)
    throw Error("CP949로 표현할 수 없는 문자가 있습니다. UTF-8을 사용하세요.");
  return buffer;
}
