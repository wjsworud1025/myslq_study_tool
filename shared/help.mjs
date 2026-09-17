import { officialHelp } from "./help-catalog.mjs";
const source = "https://dev.mysql.com/doc/refman/8.0/en/";
const entry = (title, description, syntax, example, caution, page) => ({
  title,
  description,
  syntax,
  example,
  caution,
  source: source + page,
  versions: "MySQL 8.0 / 8.4",
  review: "공식 문서 기반 · 예시는 통합 검증 대상",
});
/** @type {Record<string, any>} */
export const help = {
  ...officialHelp,
  SELECT: entry(
    "SELECT — 데이터 조회",
    "테이블에서 필요한 컬럼과 행을 조회합니다. 조회는 데이터를 변경하지 않지만 함수 호출에는 별도 영향이 있을 수 있습니다.",
    "SELECT 컬럼 FROM 테이블 WHERE 조건;",
    "SELECT 고객회사명, 마일리지 FROM 고객 LIMIT 20;",
    "행 순서는 ORDER BY가 없으면 보장되지 않습니다.",
    "select.html",
  ),
  COUNT: entry(
    "COUNT — 개수 계산",
    "COUNT(*)는 행을 셉니다. COUNT(컬럼)은 해당 컬럼이 NULL이 아닌 행만 셉니다.",
    "COUNT(*) · COUNT(컬럼) · COUNT(DISTINCT 컬럼)",
    "SELECT COUNT(*) AS 전체, COUNT(지역) AS 지역있음 FROM 고객;",
    "빈 문자열은 NULL이 아닙니다. 10, NULL, 20에서 COUNT(*)는 3, COUNT(컬럼)은 2입니다.",
    "aggregate-functions.html#function_count",
  ),
  "GROUP BY": entry(
    "GROUP BY — 그룹별 집계",
    "같은 값을 가진 행을 묶어 집계 함수를 적용합니다.",
    "SELECT 컬럼, COUNT(*) FROM 테이블 GROUP BY 컬럼;",
    "SELECT 도시, COUNT(*) AS 고객수 FROM 고객 GROUP BY 도시;",
    "집계하지 않은 컬럼은 그룹 기준과 함수적 종속 관계를 확인하세요.",
    "group-by-handling.html",
  ),
  "ORDER BY": entry(
    "ORDER BY — 결과 정렬",
    "ASC는 오름차순, DESC는 내림차순입니다.",
    "ORDER BY 컬럼 [ASC | DESC]",
    "SELECT 제품명, 단가 FROM 제품 ORDER BY 단가 DESC;",
    "같은 값 사이에서도 순서가 필요하면 고유 키를 추가하세요.",
    "select.html",
  ),
  "LEFT JOIN": entry(
    "LEFT JOIN — 왼쪽 행 유지",
    "왼쪽 테이블의 행은 모두 남기며, 오른쪽에 일치하는 행이 없으면 NULL로 표시합니다.",
    "A LEFT JOIN B ON A.키 = B.키",
    "SELECT 고객.고객번호, 주문.주문번호 FROM 고객 LEFT JOIN 주문 ON 고객.고객번호 = 주문.고객번호 LIMIT 20;",
    "오른쪽 컬럼에 대한 WHERE 조건이 일치하지 않은 행을 제외할 수 있습니다.",
    "join.html",
  ),
  JOIN: entry(
    "JOIN — 테이블 연결",
    "ON 조건에 일치하는 두 테이블의 행을 연결합니다.",
    "A JOIN B ON 조건",
    "SELECT 제품.제품명, 주문세부.주문수량 FROM 제품 JOIN 주문세부 ON 제품.제품번호 = 주문세부.제품번호 LIMIT 20;",
    "한쪽에 여러 일치 행이 있으면 결과 행 수도 늘어납니다.",
    "join.html",
  ),
  WHERE: entry(
    "WHERE — 행 조건",
    "조건이 TRUE인 행만 선택합니다. NULL 비교에는 IS NULL을 사용합니다.",
    "WHERE 조건",
    "SELECT * FROM 고객 WHERE 마일리지 >= 10000;",
    "UPDATE·DELETE에서 WHERE를 생략하면 전체 행에 영향을 줍니다.",
    "select.html",
  ),
  HAVING: entry(
    "HAVING — 집계 후 조건",
    "GROUP BY 결과에 조건을 적용합니다.",
    "GROUP BY 컬럼 HAVING COUNT(*) > 1",
    "SELECT 도시, COUNT(*) FROM 고객 GROUP BY 도시 HAVING COUNT(*) > 1;",
    "일반 행 조건은 WHERE에 두는 것이 의도를 명확히 합니다.",
    "select.html",
  ),
  SUM: entry(
    "SUM — 합계",
    "NULL이 아닌 숫자를 합산합니다.",
    "SUM(표현식)",
    "SELECT SUM(단가 * 주문수량) AS 주문금액 FROM 주문세부;",
    "대상 행이 없으면 NULL입니다.",
    "aggregate-functions.html#function_sum",
  ),
  AVG: entry(
    "AVG — 평균",
    "NULL이 아닌 값들의 평균입니다.",
    "AVG(표현식)",
    "SELECT AVG(단가) FROM 제품;",
    "NULL은 분모의 행 수에서도 제외됩니다.",
    "aggregate-functions.html#function_avg",
  ),
  LIMIT: entry(
    "LIMIT — 조회 행 제한",
    "서버가 반환하는 행 수를 명시적으로 제한합니다.",
    "LIMIT 개수 OFFSET 시작위치",
    "SELECT * FROM 고객 ORDER BY 고객번호 LIMIT 50;",
    "이 앱은 직접 작성한 SQL에 LIMIT을 몰래 추가하지 않습니다.",
    "select.html",
  ),
  NULL: entry(
    "NULL — 값이 없음",
    "빈 문자열이나 0과 다른, 알 수 없거나 존재하지 않는 값입니다.",
    "IS NULL · IS NOT NULL",
    "SELECT * FROM 주문 WHERE 발송일 IS NULL;",
    "= NULL은 NULL 판별식이 아닙니다.",
    "working-with-null.html",
  ),
  COALESCE: entry(
    "COALESCE — 첫 번째 NULL 아닌 값",
    "인자 중 처음으로 NULL이 아닌 값을 반환합니다.",
    "COALESCE(값1, 값2, ...)",
    "SELECT COALESCE(지역, '미지정') FROM 고객 LIMIT 20;",
    "빈 문자열은 NULL이 아니므로 대체하지 않습니다.",
    "comparison-operators.html#function_coalesce",
  ),
  UPDATE: entry(
    "UPDATE — 데이터 수정",
    "조건에 맞는 행의 값을 변경합니다.",
    "UPDATE 테이블 SET 컬럼 = 값 WHERE 조건;",
    "UPDATE 제품 SET 재고 = 재고 + 1 WHERE 제품번호 = 1;",
    "자동 커밋 ON이면 바로 반영됩니다. 실행 대상을 확인하세요.",
    "update.html",
  ),
  DELETE: entry(
    "DELETE — 행 삭제",
    "조건에 맞는 행을 삭제합니다.",
    "DELETE FROM 테이블 WHERE 조건;",
    "DELETE FROM 제품 WHERE 제품번호 = -1;",
    "WHERE가 없으면 전체 행이 대상입니다.",
    "delete.html",
  ),
  COMMIT: entry(
    "COMMIT — 트랜잭션 확정",
    "현재 실행 세션의 트랜잭션을 확정합니다.",
    "COMMIT;",
    "COMMIT;",
    "동일 세션을 사용하는 모든 탭에 영향을 줍니다.",
    "commit.html",
  ),
  ROLLBACK: entry(
    "ROLLBACK — 미확정 변경 취소",
    "현재 세션의 되돌릴 수 있는 미커밋 변경을 취소합니다.",
    "ROLLBACK;",
    "ROLLBACK;",
    "이미 커밋한 변경, 암묵적 커밋된 DDL은 복구하지 못합니다.",
    "commit.html",
  ),
  EXPLAIN: entry(
    "EXPLAIN — 실행계획",
    "서버가 선택한 접근 방식과 예상 비용을 확인합니다.",
    "EXPLAIN SELECT ...",
    "EXPLAIN SELECT * FROM 고객 WHERE 고객번호 = 'ACDDR';",
    "전체 스캔이 항상 잘못된 계획을 의미하지 않습니다. ANALYZE는 실제 실행입니다.",
    "explain.html",
  ),
  BIGINT: entry(
    "BIGINT — 큰 정수",
    "부호 있는 64비트 또는 UNSIGNED 정수입니다.",
    "BIGINT [UNSIGNED]",
    "SELECT CAST(9223372036854775807 AS SIGNED) AS 큰정수;",
    "표시와 전송에서 문자열을 사용해 JavaScript 숫자 정밀도 손실을 방지합니다.",
    "integer-types.html",
  ),
  DECIMAL: entry(
    "DECIMAL — 고정 소수점",
    "정해진 자릿수로 정확한 소수 값을 저장합니다.",
    "DECIMAL(전체자릿수, 소수자릿수)",
    "SELECT CAST(123.45 AS DECIMAL(10,2)) AS 금액;",
    "FLOAT·DOUBLE과 달리 정확한 십진수 계산 용도입니다.",
    "fixed-point-types.html",
  ),
};
const tokens = (text) => [
  ...text.matchAll(/[\p{L}\p{N}_$@]+|<=>|->>|!=|<>|<=|>=|:=|<<|>>|->|[^\s]/gu),
];
const trie = new Map();
for (const key of Object.keys(help)) {
  let node = trie;
  for (const token of tokens(key)) {
    const word = token[0].toUpperCase();
    if (!node.has(word)) node.set(word, new Map());
    node = node.get(word);
  }
  node.key = key;
}

// Same-length mask, including unfinished quotes while the user is editing.
// Kept separate from the execution parser so help cannot change SQL behavior.
export function helpMask(text, { noBackslashEscapes = false } = {}) {
  let result = "",
    i = 0;
  while (i < text.length) {
    const start = i,
      c = text[i],
      n = text[i + 1];
    if (c === "'" || c === '"' || c === "`") {
      i++;
      while (i < text.length) {
        if (text[i] === "\\" && c !== "`" && !noBackslashEscapes) {
          i = Math.min(text.length, i + 2);
          continue;
        }
        if (text[i++] === c) {
          if (text[i] === c) {
            i++;
            continue;
          }
          break;
        }
      }
    } else if (
      c === "#" ||
      (c === "-" && n === "-" && /\s/.test(text[i + 2] || " "))
    ) {
      while (i < text.length && text[i] !== "\n") i++;
    } else if (c === "/" && n === "*") {
      const end = text.indexOf("*/", i + 2);
      i = end < 0 ? text.length : end + 2;
    } else {
      result += c;
      i++;
      continue;
    }
    result += text.slice(start, i).replace(/[^\r\n]/g, " ");
  }
  return result;
}
export function helpMatches(text, masked = helpMask(text)) {
  const list = tokens(masked),
    found = [];
  for (let i = 0; i < list.length; i++) {
    if (list[i - 1]?.[0] === "." && /^[\p{L}_]/u.test(list[i][0])) continue;
    let node = trie,
      best = null;
    for (let j = i; j < list.length; j++) {
      node = node.get(list[j][0].toUpperCase());
      if (!node) break;
      if (node.key)
        best = {
          key: node.key,
          from: list[i].index,
          to: list[j].index + list[j][0].length,
          last: j,
          ...help[node.key],
        };
    }
    if (best) {
      const { last, ...entry } = best;
      found.push(entry);
      i = last;
    }
  }
  return found;
}
export function helpAt(text, position, masked = helpMask(text)) {
  if (position < 0 || position > text.length) return null;
  // Never show a surrounding multiword clause from inside a masked comment.
  if (
    position < text.length &&
    masked[position] === " " &&
    !/\s/.test(text[position])
  )
    return null;
  return (
    helpMatches(text, masked).find(
      (m) => position >= m.from && position <= m.to,
    ) ?? null
  );
}
export function helpSelection(text, from, to, masked = helpMask(text)) {
  if (from === to) return [];
  const seen = new Set();
  return helpMatches(text, masked).filter((m) => {
    if (m.to <= from || m.from >= to || seen.has(m.key)) return false;
    // Selecting only a comment between GROUP and BY is not a help request.
    if (!masked.slice(Math.max(from, m.from), Math.min(to, m.to)).trim())
      return false;
    seen.add(m.key);
    return true;
  });
}
