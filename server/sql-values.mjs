import {maskSQL} from '../shared/sql.mjs';

// Internal query templates only. Keep the text protocol so numeric/date/binary
// results retain the same representation as editor queries and conflict checks.
export function sqlValue(value) {
  if (value === null) return 'NULL';
  if (typeof value === 'string') {
    // Doubled quotes work with and without NO_BACKSLASH_ESCAPES. Backslashes
    // and protocol-sensitive controls use a UTF-8 hex expression in either mode.
    if (/[\\\0\x1a]/.test(value))
      return `CONVERT(X'${Buffer.from(value, 'utf8').toString('hex')}' USING utf8mb4)`;
    return "'" + value.replaceAll("'", "''") + "'";
  }
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'bigint') return String(value);
  if (typeof value === 'boolean') return value ? '1' : '0';
  if (Buffer.isBuffer(value)) return `X'${value.toString('hex')}'`;
  if (value && typeof value === 'object' && Object.keys(value).length === 1 &&
      typeof value.binary === 'string' && /^(?:[0-9a-f]{2})*$/i.test(value.binary))
    return `X'${value.binary}'`;
  throw Error('지원하지 않는 SQL 입력값입니다.');
}

export function bindValues(sql, values) {
  const slots = [...maskSQL(sql).matchAll(/\?/g)];
  if (slots.length !== values.length || slots.some(m => sql[m.index + 1] === '?'))
    throw Error('SQL 입력값 개수가 일치하지 않습니다.');
  let from = 0, result = '';
  for (let i = 0; i < slots.length; i++) {
    result += sql.slice(from, slots[i].index) + sqlValue(values[i]);
    from = slots[i].index + 1;
  }
  return result + sql.slice(from);
}
