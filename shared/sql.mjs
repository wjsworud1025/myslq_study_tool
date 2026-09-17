/** MySQL client statement boundaries. DELIMITER is consumed locally, never sent. */
export function splitSQL(source, options = {}) {
  return [...iterateSQL(source, options)];
}
export function* iterateSQL(source, options = {}) {
  let delimiter = ";",
    start = 0,
    i = 0,
    quote = "",
    lineComment = false,
    block = false;
  const push = (end) => {
    let from = start,
      to = end;
    while (from < to && /\s/.test(source[from])) from++;
    while (to > from && /\s/.test(source[to - 1])) to--;
    const sql = source.slice(from, to);
    if (maskSQL(sql).trim() || /\/\*!/.test(sql)) return { sql, from, to };
  };
  while (i < source.length) {
    const c = source[i],
      n = source[i + 1];
    if (lineComment) {
      if (c === "\n") lineComment = false;
      i++;
      continue;
    }
    if (block) {
      if (c === "*" && n === "/") {
        block = false;
        i += 2;
      } else i++;
      continue;
    }
    if (quote) {
      if (
        c === "\\" &&
        !options.noBackslashEscapes &&
        quote !== "`" &&
        !(quote === '"' && options.ansiQuotes)
      ) {
        i += 2;
        continue;
      }
      if (c === quote) {
        if (n === quote) i += 2;
        else {
          quote = "";
          i++;
        }
      } else i++;
      continue;
    }
    if (
      (i === 0 || source[i - 1] === "\n") &&
      !maskSQL(source.slice(start, i)).trim()
    ) {
      const match = source
        .slice(i)
        .match(/^[ \t]*DELIMITER[ \t]+(\S+)[ \t]*(?:\r?\n|$)/i);
      if (match) {
        delimiter = match[1];
        i += match[0].length;
        start = i;
        continue;
      }
    }
    if (source.startsWith(delimiter, i)) {
      const statement = push(i);
      i += delimiter.length;
      start = i;
      if (statement) yield statement;
      continue;
    }
    if (
      c === "#" ||
      (c === "-" && n === "-" && /\s/.test(source[i + 2] || " "))
    ) {
      lineComment = true;
      i += c === "#" ? 1 : 2;
      continue;
    }
    if (c === "/" && n === "*") {
      block = true;
      i += 2;
      continue;
    }
    if (c === "'" || c === '"' || c === "`") quote = c;
    i++;
  }
  const statement = push(source.length);
  if (statement) yield statement;
}

/** Same-length mask: strings/comments cannot trigger help or safety classification. */
export function maskSQL(text) {
  return text.replace(
    /'(?:\\[\s\S]|''|[^'])*'|"(?:\\[\s\S]|""|[^"])*"|`(?:``|[^`])*`|\/\*[\s\S]*?(?:\*\/|$)|--(?=\s|$)[^\r\n]*|#[^\r\n]*/g,
    (m) => m.replace(/[^\r\n]/g, " "),
  );
}
export function executionRange(
  source,
  from,
  to,
  mode = "current",
  options = {},
) {
  if (mode === "all") return splitSQL(source, options);
  if (to > from)
    return splitSQL(source.slice(from, to), options).map((s) => ({
      ...s,
      from: s.from + from,
      to: s.to + from,
    }));
  const list = splitSQL(source, options);
  const current =
    list.find((s) => from >= s.from && from <= s.to) ||
    list.find((s) => s.from > from) ||
    list.at(-1);
  return current ? [current] : [];
}
export function risks(sql) {
  const text = maskSQL(sql).trim().toUpperCase(),
    warnings = [];
  if (/^(CREATE|ALTER|DROP|TRUNCATE|RENAME|GRANT|REVOKE)\b/.test(text))
    warnings.push(
      "DDL·권한 변경은 암묵적 COMMIT을 일으킬 수 있습니다. ROLLBACK으로 되돌릴 수 있다고 가정하지 마세요.",
    );
  if (/^(UPDATE|DELETE)\b/.test(text) && !/\bWHERE\b/.test(text))
    warnings.push(
      "WHERE 조건이 없는 변경입니다. 전체 행에 영향을 줄 수 있습니다.",
    );
  if (/^EXPLAIN\s+ANALYZE\b/.test(text))
    warnings.push("EXPLAIN ANALYZE는 실제 SQL을 실행합니다.");
  if (
    /\b(CALL|PREPARE|EXECUTE|LOAD|LOCK|UNLOCK|SET)\b/.test(
      text.split(/\s/)[0] || "",
    ) ||
    /\/\*!/.test(sql)
  )
    warnings.push(
      "세션 설정 또는 간접 실행 구문입니다. 영향과 실행 범위를 SQL에서 확인하세요.",
    );
  return warnings;
}
export function quoteId(id) {
  if (typeof id !== "string" || !id || id.includes("\0"))
    throw Error("올바르지 않은 식별자");
  return "`" + id.replaceAll("`", "``") + "`";
}
export function serializeSQL(statements) {
  let delimiter = "$$ASTARA$$";
  while (statements.some((s) => s.sql.includes(delimiter))) delimiter += "_";
  return (
    "DELIMITER " +
    delimiter +
    "\n" +
    statements.map((s) => s.sql + delimiter).join("\n") +
    "\nDELIMITER ;"
  );
}
