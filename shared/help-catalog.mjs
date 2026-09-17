import catalog from "./mysql-help.json" with { type: "json" };
import { koreanTopics } from "./help-ko.mjs";

export const officialHelp = {};
for (const [key, topic] of Object.entries(catalog.entries)) {
  const clean = topic.description.replace(/\nURL: [^\n]+\n?/g, "").trim();
  const paragraphs = clean.split(/\n\s*\n/);
  const syntax = clean.startsWith("Syntax:")
    ? paragraphs.shift().replace(/^Syntax:\s*/, "")
    : key;
  const translated = koreanTopics[key];
  if (!translated) throw new Error(`한국어 도움말 누락: ${key}`);
  officialHelp[key] = {
    title: `${key} — ${translated.title}`,
    description: translated.description,
    syntax,
    example: topic.example || syntax,
    caution:
      translated.caution ||
      `사용 중인 MySQL 버전에 따라 지원 여부와 세부 동작이 다를 수 있습니다. 이 설명은 MySQL ${topic.series} 공식 도움말을 바탕으로 작성했습니다.`,
    source: topic.url,
    versions: `MySQL ${topic.series}`,
    review: `SQL 입문자를 위한 한국어 설명 · 공식 원본 생성일: ${topic.generated}`,
    originalText: clean,
    language: "ko",
    related: [],
  };
}
for (const [key, topics] of Object.entries(catalog.aliases)) {
  if (!officialHelp[key])
    officialHelp[key] = {
      ...officialHelp[topics[0]],
      title: `${key} — ${topics[0]} 관련 용어`,
      description: `${key}는 ${topics[0]} 설명과 연결된 용어입니다. 같은 용어가 여러 문장에서 쓰이면 아래의 관련 도움말에서 사용 중인 문장을 골라 보세요.\n\n${officialHelp[topics[0]].description}`,
    };
  officialHelp[key].related = topics;
}
for (const [key, series] of Object.entries(catalog.lexical))
  if (!officialHelp[key]) {
    officialHelp[key] = {
      title: `${key} — MySQL 구문 키워드`,
      description: `${key}는 MySQL ${series}의 구문 키워드입니다. 독립 명령이 아닌 구문 요소일 수 있으며, 공식 HELP에 이 단어의 개별 설명은 없습니다. 사용하는 문장 전체의 도움말과 공식 키워드 문서를 함께 확인하세요.`,
      syntax: key,
      example:
        "이 용어가 포함된 문장 전체를 선택하면 함께 쓰인 명령어의 설명을 고를 수 있습니다.",
      caution:
        "키워드로 등록된 것과 모든 문맥에서 단독 실행 가능한 것은 다릅니다.",
      source:
        "https://dev.mysql.com/doc/refman/" + series + "/en/keywords.html",
      versions: `MySQL ${series}`,
      review: "MySQL 공식 어휘 정의 기반 · 개별 HELP 항목 없음",
      related: [],
    };
  }

// Korean explanations for frequent query elements whose official HELP entry is
// either English or shared with a larger statement. Original text stays available.
const korean = {
  OVER: [
    "윈도 함수 범위",
    "윈도 함수가 계산할 행의 묶음과 정렬·프레임을 지정합니다. GROUP BY와 달리 원래 행을 유지한 채 계산 결과를 붙입니다.",
    "SELECT 제품명, ROW_NUMBER() OVER (ORDER BY 단가 DESC) AS 순위 FROM 제품;",
    "window-functions-usage.html",
  ],
  WINDOW: [
    "윈도 정의 재사용",
    "SELECT에서 이름 있는 윈도를 정의하고 OVER에서 재사용합니다.",
    "SELECT 제품명, SUM(단가) OVER w FROM 제품 WINDOW w AS ();",
    "window-functions-named-windows.html",
  ],
  PARTITION: [
    "분할 기준",
    "윈도 함수의 PARTITION BY에서는 계산할 행을 그룹으로 나눕니다. 테이블 정의의 PARTITION은 물리적 파티션 구문입니다.",
    "SELECT 도시, COUNT(*) OVER (PARTITION BY 도시) FROM 고객;",
    "window-functions-usage.html",
  ],
  "PARTITION BY": [
    "윈도 계산 그룹",
    "OVER 안에서 같은 값을 가진 행끼리 묶어 윈도 함수를 계산합니다. 결과 행 자체를 줄이지 않습니다.",
    "SELECT 도시, COUNT(*) OVER (PARTITION BY 도시) FROM 고객;",
    "window-functions-usage.html",
  ],
  RECURSIVE: [
    "재귀 공통 테이블 식",
    "WITH RECURSIVE에서 앞 단계 결과를 다시 참조하는 공통 테이블 식을 허용합니다. 재귀를 멈추는 조건이 필요합니다.",
    "WITH RECURSIVE n AS (SELECT 1 AS v UNION ALL SELECT v + 1 FROM n WHERE v < 5) SELECT * FROM n;",
    "with.html",
  ],
  WITH: [
    "공통 테이블 식",
    "한 문장 안에서 참조할 이름 있는 임시 결과를 정의합니다. WITH RECURSIVE는 재귀 참조를 허용합니다.",
    "WITH p AS (SELECT 제품명 FROM 제품) SELECT * FROM p;",
    "with.html",
  ],
  ROWS: [
    "행 개수 기준 프레임",
    "윈도 함수에서 현재 행을 기준으로 앞뒤 몇 개의 행을 계산할지 지정합니다.",
    "SELECT SUM(단가) OVER (ORDER BY 제품번호 ROWS BETWEEN 1 PRECEDING AND CURRENT ROW) FROM 제품;",
    "window-functions-frames.html",
  ],
  RANGE: [
    "정렬 값 기준 프레임",
    "윈도 함수에서 ORDER BY 값의 범위를 기준으로 계산할 행을 정합니다. 테이블 파티션 구문에서는 값의 범위별 분할을 뜻합니다.",
    "SELECT SUM(단가) OVER (ORDER BY 단가 RANGE BETWEEN UNBOUNDED PRECEDING AND CURRENT ROW) FROM 제품;",
    "window-functions-frames.html",
  ],
  "PRIMARY KEY": [
    "기본 키",
    "각 행을 식별하는 컬럼 또는 컬럼 조합입니다. 중복과 NULL을 허용하지 않으며 테이블당 하나만 정의합니다.",
    "CREATE TABLE 예시 (번호 INT PRIMARY KEY);",
    "create-table.html",
  ],
  "UNION ALL": [
    "결과 이어 붙이기",
    "여러 조회 결과를 중복 제거 없이 이어 붙입니다. 대응하는 컬럼 수와 자료형 호환성을 확인하세요.",
    "SELECT 1 AS 값 UNION ALL SELECT 1;",
    "union.html",
  ],
  AS: [
    "별칭 지정",
    "출력 컬럼이나 테이블에 쿼리 안에서 사용할 별칭을 지정합니다. 원래 이름을 변경하지 않습니다.",
    "SELECT title AS 도서명 FROM product;",
    "select.html",
  ],
  FROM: [
    "조회 대상",
    "데이터를 읽을 테이블·뷰 또는 파생 테이블을 지정합니다. JOIN과 함께 여러 테이블을 연결할 수 있습니다.",
    "SELECT 제품명 FROM 제품;",
    "select.html",
  ],
  ROUND: [
    "반올림",
    "ROUND(값, 자릿수)는 지정한 소수 자릿수로 반올림합니다. 자릿수를 생략하면 0이며 음수이면 정수 부분을 반올림합니다. 정확한 수와 근삿값 자료형의 반올림 방식은 다를 수 있습니다.",
    "SELECT ROUND(123.456, 2);",
    "mathematical-functions.html#function_round",
  ],
  MIN: [
    "최솟값",
    "그룹에서 NULL이 아닌 값의 최솟값을 반환합니다. 대상 값이 없으면 NULL입니다.",
    "SELECT MIN(단가) FROM 제품;",
    "aggregate-functions.html#function_min",
  ],
  MAX: [
    "최댓값",
    "그룹에서 NULL이 아닌 값의 최댓값을 반환합니다. 대상 값이 없으면 NULL입니다.",
    "SELECT MAX(단가) FROM 제품;",
    "aggregate-functions.html#function_max",
  ],
  DISTINCT: [
    "중복 제거",
    "SELECT에 지정한 컬럼 조합이 같은 결과 행의 중복을 제거합니다.",
    "SELECT DISTINCT 도시 FROM 고객;",
    "select.html",
  ],
  ASC: [
    "오름차순 정렬",
    "ORDER BY에서 값을 오름차순으로 정렬합니다. 정렬 방향을 생략하면 ASC입니다.",
    "SELECT 제품명 FROM 제품 ORDER BY 제품명 ASC;",
    "select.html",
  ],
  DESC: [
    "내림차순 또는 구조 확인",
    "ORDER BY 뒤에서는 내림차순 정렬입니다. 문장 시작에서 DESC 테이블명은 DESCRIBE의 축약형으로 테이블 구조를 확인합니다.",
    "SELECT 제품명, 단가 FROM 제품 ORDER BY 단가 DESC;",
    "describe.html",
  ],
  ON: [
    "조인 조건",
    "JOIN으로 연결할 행의 조건을 지정합니다. 다른 구문에서도 사용되므로 주변 문맥을 함께 확인하세요.",
    "SELECT * FROM 고객 JOIN 주문 ON 고객.고객번호 = 주문.고객번호;",
    "join.html",
  ],
  AND: [
    "모든 조건 충족",
    "두 조건이 모두 참일 때 참입니다. NULL이 포함되면 SQL의 3값 논리가 적용됩니다.",
    "SELECT * FROM 제품 WHERE 단가 > 1000 AND 재고 > 0;",
    "logical-operators.html",
  ],
  OR: [
    "하나 이상의 조건 충족",
    "조건 중 하나라도 참이면 참입니다. AND와 함께 쓸 때는 괄호로 조건 묶음을 명확히 하세요.",
    "SELECT * FROM 고객 WHERE 도시 = '서울' OR 도시 = '부산';",
    "logical-operators.html",
  ],
  NOT: [
    "조건 부정",
    "조건의 참과 거짓을 뒤집습니다. NULL에 대한 부정은 NULL입니다.",
    "SELECT * FROM 고객 WHERE NOT (도시 = '서울');",
    "logical-operators.html",
  ],
  BETWEEN: [
    "범위 조건",
    "하한 이상이면서 상한 이하인지 비교합니다. 양쪽 경계 값을 모두 포함합니다.",
    "SELECT * FROM 제품 WHERE 단가 BETWEEN 1000 AND 5000;",
    "comparison-operators.html#operator_between",
  ],
  IN: [
    "목록 또는 하위 쿼리 비교",
    "값이 목록이나 하위 쿼리 결과에 포함되는지 확인합니다. NOT IN의 비교 대상에 NULL이 있으면 결과에 주의하세요.",
    "SELECT * FROM 고객 WHERE 도시 IN ('서울', '부산');",
    "comparison-operators.html#operator_in",
  ],
  LIKE: [
    "문자 패턴 비교",
    "%는 길이 0 이상의 문자열, _는 한 문자를 나타냅니다. 대소문자 구분은 비교에 쓰는 콜레이션의 영향을 받습니다.",
    "SELECT * FROM 고객 WHERE 고객회사명 LIKE '%상사%';",
    "string-comparison-functions.html#operator_like",
  ],
  IFNULL: [
    "NULL 대체",
    "첫 번째 값이 NULL이면 두 번째 값을 반환하고, NULL이 아니면 첫 번째 값을 반환합니다.",
    "SELECT IFNULL(마일리지, 0) FROM 고객;",
    "flow-control-functions.html#function_ifnull",
  ],
  CASE: [
    "조건별 결과",
    "WHEN 조건을 차례로 평가하여 처음 일치한 THEN 값을 반환합니다. ELSE를 생략하고 일치하는 조건이 없으면 NULL입니다. 저장 프로그램의 CASE 문은 별도 구문입니다.",
    "SELECT CASE WHEN 단가 >= 10000 THEN '고가' ELSE '일반' END FROM 제품;",
    "flow-control-functions.html#operator_case",
  ],
  WHEN: [
    "분기 조건",
    "CASE에서 비교할 값이나 조건을 지정합니다. 일치하면 뒤의 THEN 결과를 사용합니다.",
    "SELECT CASE WHEN 1 = 1 THEN '참' ELSE '거짓' END;",
    "flow-control-functions.html#operator_case",
  ],
  THEN: [
    "분기 결과",
    "CASE 표현식에서 조건이 일치할 때 반환할 값을 지정합니다. 저장 프로그램의 IF에서는 실행할 문장 앞에 사용합니다.",
    "SELECT CASE WHEN 1 = 1 THEN '참' END;",
    "flow-control-functions.html",
  ],
  ELSE: [
    "그 밖의 경우",
    "앞의 분기 조건에 해당하지 않을 때 사용할 결과나 실행할 문장을 지정합니다.",
    "SELECT CASE WHEN 1 = 0 THEN '참' ELSE '거짓' END;",
    "flow-control-functions.html",
  ],
  END: [
    "블록 또는 표현식 종료",
    "CASE 표현식이나 BEGIN 등으로 시작한 저장 프로그램 블록을 끝냅니다. 어떤 구문을 종료하는지는 주변 문맥에 따라 달라집니다.",
    "SELECT CASE WHEN 1 = 1 THEN 1 ELSE 0 END;",
    "flow-control-functions.html",
  ],
  INSERT: [
    "행 추가",
    "테이블에 새 행을 추가합니다. 대상 컬럼을 명시하면 값의 대응 관계를 분명하게 할 수 있습니다.",
    "INSERT INTO 대상테이블 (컬럼1, 컬럼2) VALUES (값1, 값2);",
    "insert.html",
  ],
  INTO: [
    "입력 또는 출력 대상",
    "INSERT에서는 추가할 테이블을, SELECT INTO에서는 변수나 파일 등 결과의 저장 대상을 지정합니다.",
    "INSERT INTO 대상테이블 (컬럼) VALUES (값);",
    "insert.html",
  ],
  VALUES: [
    "입력 값 목록",
    "INSERT에서 추가할 행의 값을 괄호로 묶어 지정합니다. 독립 VALUES 문과 함수 형태는 버전에 따른 차이를 확인하세요.",
    "INSERT INTO 대상테이블 (컬럼) VALUES (1), (2);",
    "insert.html",
  ],
  USE: [
    "기본 DB 선택",
    "이 연결에서 이후 쿼리에 사용할 기본 데이터베이스를 선택합니다.",
    "USE hyundai;",
    "use.html",
  ],
  "IS NULL": [
    "NULL 여부",
    "값이 NULL인지 검사합니다. NULL과의 비교에는 = NULL 대신 IS NULL을 사용합니다.",
    "SELECT * FROM 고객 WHERE 지역 IS NULL;",
    "comparison-operators.html#operator_is-null",
  ],
  "IS NOT NULL": [
    "NULL이 아닌 값",
    "값이 NULL이 아닌 행이나 표현식을 판별합니다.",
    "SELECT * FROM 고객 WHERE 지역 IS NOT NULL;",
    "comparison-operators.html#operator_is-not-null",
  ],
  "INNER JOIN": [
    "조건에 맞는 행 연결",
    "조인 조건이 일치하는 행을 연결합니다.",
    "SELECT * FROM 고객 INNER JOIN 주문 ON 고객.고객번호 = 주문.고객번호;",
    "join.html",
  ],
  "RIGHT JOIN": [
    "오른쪽 행 유지",
    "오른쪽 테이블의 모든 행을 유지합니다. 왼쪽에 일치하는 행이 없으면 왼쪽 컬럼은 NULL입니다.",
    "SELECT * FROM 주문 RIGHT JOIN 고객 ON 주문.고객번호 = 고객.고객번호;",
    "join.html",
  ],
  "CROSS JOIN": [
    "테이블 조합",
    "조건 없이 사용하면 두 테이블 행의 모든 조합을 만듭니다. 결과가 커질 수 있습니다.",
    "SELECT * FROM 부서 CROSS JOIN 마일리지등급;",
    "join.html",
  ],
  OFFSET: [
    "건너뛸 행 수",
    "LIMIT과 함께 앞에서 건너뛸 행 수를 지정합니다. 안정된 페이지 구분을 위해 ORDER BY를 함께 사용하세요.",
    "SELECT * FROM 고객 ORDER BY 고객번호 LIMIT 10 OFFSET 20;",
    "select.html",
  ],
  DELIMITER: [
    "문장 구분자 변경",
    "클라이언트에서 문장 끝을 구분하는 문자열을 변경합니다. 서버 SQL 명령이 아니며 저장 프로그램 작성에 사용합니다.",
    "DELIMITER $$\nSELECT 1$$\nDELIMITER ;",
    "stored-programs-defining.html",
  ],
};
for (const [key, [title, description, example, page]] of Object.entries(
  korean,
)) {
  officialHelp[key] = {
    ...officialHelp[key],
    title: `${key} — ${title}`,
    description,
    example,
    syntax: officialHelp[key]?.syntax || key,
    source: "https://dev.mysql.com/doc/refman/8.4/en/" + page,
    caution:
      officialHelp[key]?.caution ||
      "지원 여부는 연결한 MySQL 버전과 사용 문맥에 따라 달라집니다.",
    versions: "MySQL 8.0 / 8.4",
    review: "한국어 요약 · 공식 원문 참조",
  };
}
