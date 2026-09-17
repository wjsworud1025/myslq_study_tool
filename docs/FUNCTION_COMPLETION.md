# 0.5.4 함수 자동완성·인자 색상 안내

2026-09-16. 기존 한국어 사전의 공식 함수 구문을 자동완성에 연결했습니다. SQL 실행 방식이나 DB 데이터를 변경하는 패치는 아닙니다.

## 사용 방법

- `ROU`, `DATE_F`, `TIMESTAMPD` 등을 입력하면 함수 후보가 표시됩니다. `Ctrl+Space`로도 열 수 있습니다.
- 방향키로 선택한 뒤 **Tab 또는 Enter**로 확정합니다. 함수 괄호를 추가하고 인자 입력 위치로 이동합니다. 이미 있는 괄호는 유지합니다.
- 후보 설명과 함수 입력 안내에 한국어 설명·대표 인자 형식을 표시합니다. 중첩 함수에서는 커서가 있는 함수와 인자를 안내합니다. **Esc**로 안내를 닫을 수 있습니다.
- `INSERT`, `REPLACE`, `TRUNCATE`처럼 명령과 함수 이름이 겹치면 기존 키워드를 유지하고 함수 후보는 `INSERT()`처럼 구분합니다.
- 문자열·주석·인용된 식별자·객체명 뒤의 점에서는 함수 자동완성을 제한합니다. 기존 테이블·컬럼 자동완성은 유지합니다.

## 인자 표시

| 색상 | 의미 | 예 |
|---|---|---|
| 주황 | 숫자 | ROUND의 값·소수 자릿수 |
| 초록 | 문자열 | DATE_FORMAT의 format |
| 파랑 | 날짜·시간 | DATE_FORMAT의 date |
| 보라 | JSON 문서 | JSON_EXTRACT의 json_doc |
| 분홍 | 단위·자료형·구문 요소 | TIMESTAMPDIFF의 unit, CAST의 AS/type |
| 회청색 | 일반 값·식 | IFNULL의 expr1·expr2 |

현재 인자는 굵게 밑줄을 표시하며 범례도 함께 제공합니다. 밝은 테마와 어두운 테마의 색을 구분했습니다. 색상은 **인자의 용도 안내**이며 실제 입력값·컬럼의 자료형을 분석하거나 오류를 판정하는 기능은 아닙니다. 확실하지 않은 형식은 일반 값·식으로 표시합니다.

## 사전 검토 결과와 범위

현재 사전에서 대표 호출 구문을 가진 **410개 함수 항목**을 연결했습니다. `IF FUNCTION`, `DATE FUNCTION` 등 함수용 별도 제목과 `CURRENT_DATE` 계열의 괄호 선택 구문도 포함했습니다. `ENUM`, `VARCHAR`, DDL 설명 등 함수가 아닌 항목은 제외했습니다.

사전은 MySQL 8.0/8.4 공식 도움말의 합집합입니다. 일부 항목은 버전·설치 구성·추가 컴포넌트에 따라 사용할 수 있으므로, 후보가 나타나는 것이 현재 서버에서 실행 가능하다는 보증은 아닙니다. 안내에 출처 버전을 표시합니다. 별도 서버 권한 조회나 함수 실행은 하지 않습니다.

## 검증

- 전체 자동 검사 **103/103 통과**: [로그](../artifacts/function-completion-all-tests.log).
- 전체 410개 함수가 실제 자동완성 소스에 한 번씩 등록되는지, 명령어 충돌 분리, 테이블 후보 유지, 주석·문자열 제외, 인자 색상·중첩 위치를 검사했습니다: [회귀 검사](../tests/function-completion.test.mjs).
- 실제 편집 화면에서 8개 주요 함수의 자동 표시·수동 호출·중복 방지, Tab·Enter 확정, 기존 괄호 유지, 중첩 인자 안내, 양쪽 테마, 주석·문자열 제외를 확인했습니다: [화면 검사 결과](../artifacts/function-completion-ui.json).
- 기존 누락 재현 스크립트도 수정 후 통과했습니다: [수정 후 후보](../artifacts/completion-diagnosis-after.json).
- 사용설명서를 0.5.4로 갱신했으며 23쪽을 유지하고 변경한 자동완성 안내 페이지를 렌더링 확인했습니다.

최종 패키지의 제품 파일 36개·Codex 실행 구성 6개 및 설명서 사본이 소스와 일치했습니다: [패키지 대조](../artifacts/package-0.5.4.json).

실제 0.5.4 실행본에서 함수 자동완성·Tab 확정·인자 강조·Esc 닫기·SQL 미실행을 확인했습니다. 기존 편집 워크플로우, 도움말 검색, SQL 검사기까지 **네이티브 검사 4개 모두 통과**했습니다. 자동완성 표시 직후에는 편집기 자체의 키 입력 활성화 대기 시간이 있어 검사도 해당 대기 시간을 반영했습니다. Esc 처리 우선순위를 보강한 뒤 화면 검사 6개와 관련 단위 검사 4개를 다시 통과했습니다.

- [자동완성 실행본 검사](../artifacts/function-completion-function-completion-desktop.log)
- [기존 편집 워크플로우](../artifacts/function-completion-ui-workflows.log)
- [도움말 검색](../artifacts/function-completion-help-search-desktop-test.log)
- [SQL 검사기](../artifacts/function-completion-sql-checker-desktop-test.log)

[0.5.4 개인용 설치 파일](../release/installer/Astara-DB-Studio-Setup-0.5.4-x64.exe)을 생성했습니다. SHA-256: `5b3769191f529843bb170ee554b71b269b4c0275f423509ffdd0c8b851cbbb6f`.

외부 배포나 사용자 앱의 자동 업데이트는 하지 않았습니다. 이번에는 설치·제거 전체 절차를 반복하지 않았으며, 검수 범위는 패키지 대조와 실행본 기능 검사입니다. 개인용 무서명 배포 방식은 기존과 같습니다.

![밝은 테마의 인자 안내](../artifacts/function-completion-light.png)
![어두운 테마의 인자 안내](../artifacts/function-completion-dark.png)
