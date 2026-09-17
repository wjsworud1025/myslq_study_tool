import { splitSQL, maskSQL } from './sql.mjs';

function unfinished(source) {
  let quote = '', start = -1;
  for (let i = 0; i < source.length; i++) {
    const c = source[i], n = source[i + 1];
    if (quote === '/*') {
      if (c === '*' && n === '/') { quote = ''; i++; }
    } else if (quote) {
      if (c === '\\' && quote !== '`') i++;
      else if (c === quote) {
        if (n === quote) i++;
        else quote = '';
      }
    } else if (c === '#' || (c === '-' && n === '-' && /\s/.test(source[i + 2] || ' '))) {
      const end = source.indexOf('\n', i);
      if (end < 0) break;
      i = end;
    } else if (c === '/' && n === '*') { quote = '/*'; start = i++; }
    else if (c === "'" || c === '"' || c === '`') { quote = c; start = i; }
  }
  return quote ? start : -1;
}

// The parser reports code-point columns; CodeMirror uses UTF-16 offsets.
export function sqlOffset(sql, line, column) {
  const lines = sql.split('\n');
  const row = Math.max(0, Math.min(lines.length - 1, line - 1));
  return lines.slice(0, row).reduce((n, s) => n + s.length + 1, 0)
    + Array.from(lines[row]).slice(0, Math.max(0, column - 1)).join('').length;
}

export function checkSQL(source, sqlMode, parser) {
  if (!source.trim()) return [];
  const note = (message) => [{ from: 0, to: Math.min(1, source.length), severity: 'warning', source: 'SQL 검사', message }];
  if (source.length > 100000) return note('문서가 100,000자를 넘어 자동 문법 검사를 생략했습니다. SQL 실행은 가능합니다.');
  if (/ANSI_QUOTES|NO_BACKSLASH_ESCAPES|PIPES_AS_CONCAT|HIGH_NOT_PRECEDENCE/i.test(sqlMode))
    return note('현재 SQL 모드의 문법은 검사기가 정확하게 판별하지 못해 검사를 생략했습니다. SQL 실행은 가능합니다.');
  const diagnostics = [];
  const open = unfinished(source);
  for (const statement of splitSQL(source)) {
    if (open >= statement.from && open < statement.to) continue;
    const errors = parser.validate(statement.sql);
    if (!errors.length) continue;
    // One finding per statement avoids cascades caused by the same missing token.
    const error = errors[0];
    const local = Math.min(statement.sql.length, sqlOffset(statement.sql, error.startLine, error.startColumn));
    const from = statement.from + Math.min(local, Math.max(0, statement.sql.length - 1));
    const to = Math.min(statement.to, Math.max(from + 1, statement.from + sqlOffset(statement.sql, error.endLine, error.endColumn)));
    const advanced = /\b(CREATE|ALTER)\b|\b(JSON_TABLE|MATCH_RECOGNIZE)\b|\/\*!/i.test(maskSQL(statement.sql)) || statement.sql.includes('/*!');
    const ending = local >= statement.sql.length;
    diagnostics.push({ from, to, severity: advanced || ending ? 'warning' : 'error', source: '로컬 MySQL 문법 검사',
      message: advanced
        ? '검사기가 이 구문을 해석하지 못했습니다. MySQL 버전 또는 지원 문법 차이일 수 있습니다. 실행 결과로 확인하세요.'
        : ending
          ? '문장이 아직 완성되지 않은 것 같습니다. 마지막에 필요한 테이블명, 값 또는 닫는 괄호가 있는지 확인하세요.'
          : '이 위치에서 문법이 이어지지 않습니다. 앞부분의 쉼표·괄호·따옴표와 명령어 순서를 확인하세요. 표시 위치는 원인이 발견된 지점입니다.',
    });
    if (diagnostics.length >= 50) break;
  }
  if (open >= 0) diagnostics.push({ from: open, to: open + 1, severity: 'warning', source: 'SQL 검사', message: '따옴표 또는 주석이 아직 닫히지 않았습니다. 입력을 마치고 닫는 기호를 확인하세요.' });
  return diagnostics;
}
