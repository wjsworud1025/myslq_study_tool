# Astara DB Studio 검수 보고서

검수 기록 생성: 2026-09-14T07:37:25.572Z  
대상: Windows x64 / Astara 0.1.0 / 실제 MySQL 8.0.17

## 판정

**구현한 기능의 자동 검수는 통과했습니다. 정식 V1 출시 승인은 유보합니다.**

단위 검증 13개, 실제 DB 통합 검증 32개, 기본 UI 검증 11개, 추가 작업 흐름 검증 7개 — 총 **63개 자동 기능 검증**을 통과했습니다. 추가로 패키징한 Windows 실행 파일의 시작, renderer 격리, 실제 파일 열기·저장, 프로젝트 폴더 탐색, 미허용 파일 핸들 차단을 확인했습니다.

성능 목표 전체 및 실제 수업 환경의 사용성 비교는 이 결과로 대체하지 않습니다. 이 빌드를 기획안 17.3의 최종 출시 승인 버전이라고 표시하지 않습니다.

## 원본 데이터와 검수 DB

기존 MySQL80 서비스와 별개로 같은 설치의 mysqld 8.0.17을 `127.0.0.1:3308`에서 실행했습니다. 데이터 경로는 프로젝트 내부 `.local/mysql-data`, DB는 `astara_validation`입니다.

원본 스키마의 한글 테이블·컬럼 정의를 사용했습니다. 원본의 `DROP DATABASE HYUNDAI`, `CREATE DATABASE HYUNDAI`, `USE HYUNDAI`는 실행하지 않았습니다. 기존 실습 DB와 원본 CSV·SQL은 수정하지 않았습니다. 테스트 초기화 스크립트는 서버의 실제 데이터 경로를 확인하고 지정된 검수 DB만 초기화합니다.

| 테이블       | 가져온 행 | CSV                        |
| ------------ | --------: | -------------------------- |
| 고객         |        93 | customer_workbench.csv     |
| 부서         |         4 | department_workbench.csv   |
| 사원         |        10 | employee_workbench.csv     |
| 마일리지등급 |         5 | mileagegrade_workbench.csv |
| 주문         |       830 | order_workbench.csv        |
| 주문세부     |     2,130 | orderdetail_workbench.csv  |
| 제품         |        78 | product_workbench.csv      |

합계 **3,150행**입니다. 영문 CSV 헤더는 명시적으로 한글 컬럼에 매핑했습니다. 검수용 초기 로딩은 빈 필드와 `\N`을 NULL로 변환하도록 지정했습니다. 일반 가져오기 화면에서는 사용자가 빈 문자열 유지/NULL 변환을 선택합니다.

모든 행의 값을 PK 기준으로 대조했습니다. 정수·문자·날짜·NULL은 문자열 또는 NULL로 일치했고, 원본 스키마의 `주문세부.할인율 FLOAT`는 32비트 부동소수점 값 기준으로 일치했습니다. **671개 FLOAT 값은 CSV와 서버의 반환 문자열이 달랐습니다.** 예를 들어 CSV의 `0.150000006`은 MySQL에서 `0.15`로 반환됩니다. 이것을 원문 문자열 일치로 간주하지 않았습니다. 앱은 서버 문자열을 그대로 표시하며 가져오기 미리보기에 근사 수치형 안내를 제공합니다.

원본에는 **FK 0개**가 정의되어 있습니다. 기본 ERD에 관계선이 없는 것이 정상입니다. 별도 검수 테이블에 실제 FK를 생성한 시나리오에서만 메타데이터의 관계가 반환되는 것을 확인했고, 이 검수 테이블은 삭제했습니다.

원본 경로·SHA-256·매핑·행 수: [fixtures.json](../artifacts/fixtures.json)

## 구현과 검증 범위

| 기능          | 검수한 동작                                                                                         |
| ------------- | --------------------------------------------------------------------------------------------------- |
| 연결·프로필   | 접속 테스트와 연결 구분, 실제 버전, TLS 체인·서버 신원 검증, 비밀번호 제외 저장                     |
| 탐색·캐시     | DB·테이블·뷰·루틴 메타데이터, 한글 컬럼, PK·복합키·실제 FK, 인덱스·DDL, 새로고침                    |
| SQL 에디터    | 다중 탭, SQL 파일, 포맷팅, 찾기, 주석, Ctrl+Enter, 현재·전체 실행, 범위 파서의 선택 영역 검증       |
| 스크립트      | 문자열·주석·프로시저·DELIMITER, SQL 모드 변경, 오류 후 중단·미실행 상태                             |
| 결과          | 500행씩 UI 수신, 가상화, 필터·정렬, 셀 상세, CSV 다운로드, 실행 시점 SQL 보존                       |
| 타입          | BIGINT·DECIMAL 정밀도, 날짜, 한글, NULL·빈 문자열·0, 바이너리 hex, 정확한 숫자 정렬                 |
| 세션          | 동일 세션 재실행 차단, 독립 세션, 직접 트랜잭션 SQL과 UI 상태 일치                                  |
| 트랜잭션·취소 | 자동 커밋 OFF·ROLLBACK, COMMIT, DDL 암묵적 커밋, 실제 취소 확인, 취소 후 정상 종료 응답 구분        |
| 결과 상한     | 20,000행/16MiB 보관 상한, 부분 결과 표시, 원본 SQL의 LIMIT 비변경                                   |
| 데이터 편집   | SQL 미리보기 전 변경 없음, 기본 키 기반 잠금·대조, 두 세션 충돌, 수동 트랜잭션 롤백                 |
| CSV           | 제공 CSV 입력·전체 값 대조, UTF-8·BOM·CP949, NULL·빈 값·인용된 줄바꿈, 원자적 실패, 200행 구간 반영 |
| 구조 편집     | 생성·컬럼 변경·인덱스·키 SQL 생성 및 실제 DDL, 오류/암묵적 커밋 안내                                |
| 도움말        | 기본 구문·함수 예시의 실제 실행, SQL 호버·고정·문자열/주석 제외, 실제 객체 메타데이터               |
| ERD           | 실제 7개 테이블, FK 없음 표시, 검색·확대/축소·이동·선택 표시                                        |
| 실행계획      | EXPLAIN의 원본 컬럼·값 보존. ANALYZE는 이 서버 버전에서 비활성화                                    |
| 복원·히스토리 | SQL 기록/불러오기 구분, 결과 비저장, 초안 복원, 재시작 시 세션·SQL 자동 재실행 없음                 |
| Windows 파일  | 명시적으로 선택한 실제 SQL 파일 열기·덮어쓰기, 프로젝트 SQL 폴더, 허용되지 않은 핸들 거부           |
| 보안          | API 토큰·출처 검사, 비밀번호 제외 프로필, Node integration OFF, context isolation ON, sandbox ON    |

## 성능 측정과 미통과 기준

현재 PC에서의 자동화 측정입니다. 기획안의 8GB 기준 PC, 실제 수업 중 브라우저·IDE 동시 실행 환경과 동일한 조건은 아닙니다. 측정 구간이 다른 값을 목표 수치와 직접 동일시하지 않습니다.

| 측정                                        |    결과 | 해석                                                                                       |
| ------------------------------------------- | ------: | ------------------------------------------------------------------------------------------ |
| 브라우저 페이지 요청 → 에디터 표시 p95      | 540.8ms | 5회, 실제 데스크톱 프로세스 시작 제외                                                      |
| 1만 줄 SQL 파일 합성 입력 → 다음 프레임 p95 |  25.3ms | 30회, 실제 물리 키보드·한글 IME 조합 미포함                                                |
| 최초 배포본 실행 자동화 → 에디터            | 10.27초 | 1회, Playwright 연결 비용 포함. 2초 목표 통과로 처리하지 않음                              |
| 배포본 유휴 프로세스 Working Set 합계       | 435.4MB | 250MB 목표 미달. 공유 페이지가 중복 합산될 수 있으나 현재 기준을 바꾸어 통과 판정하지 않음 |

추가로 새 앱 데이터 폴더를 사용해 순차 실행했습니다. OS 파일 캐시는 남을 수 있습니다.

최초 기능 검수의 메모리 스냅샷에는 GPU 프로세스가 포함되지 않았습니다. 반복 실행에서는 GPU를 포함한 4개 프로세스를 확인했으며, **성능 예산 판정에는 GPU를 포함한 더 큰 합계를 사용합니다.** 반복 시작이 빨랐다는 이유로 최초 10초 기록을 삭제하지 않았습니다.

| 측정     | 에디터 표시까지 | Working Set 합계 |
| -------- | --------------: | ---------------: |
| 재실행 1 |          0.93초 |          435.4MB |
| 재실행 2 |          1.12초 |          430.1MB |
| 재실행 3 |          1.18초 |          432.9MB |

입력 동기화를 150ms 단위로 묶어 같은 측정의 p95가 약 57ms에서 약 25–26ms로 개선되었습니다. 실제 실행·파일 저장은 에디터의 최신 값을 직접 읽습니다. 타이핑 중 SQL을 과거 버전으로 실행하지 않습니다.

전체 10탭의 400MB 예산, 500행×20열 렌더링 p95, 캐시된 탭 전환 p95, 물리 IME, 실제 학원 환경은 정식 목표 시험을 완료하지 않았습니다. 백엔드 큐 응답 시간이나 캐시 조회 시간은 UI 반응성 수치로 대체하지 않았습니다.

근거: [performance.json](../artifacts/performance.json), [desktop-results.json](../artifacts/desktop-results.json), [desktop-benchmark.json](../artifacts/desktop-benchmark.json)

## 기획안 대비 남은 항목

- **프레임워크:** Tauri/Rust 대신 Electron/Node를 사용했습니다. 유휴 메모리·최초 시작 목표를 만족하지 못하므로 채택을 최종 확정하지 않습니다.
- **지원 버전:** 실제 설치된 MySQL 8.0.17에서 검증했습니다. 지정된 최신 8.0·8.4 및 Windows 10 호환성은 미검증입니다. 8.0.18 이상에서 제공되는 EXPLAIN ANALYZE의 실제 실행 검수도 남아 있습니다.
- **실제 사용성:** 물리 한글 IME, 125%·150% 디스플레이 배율, 스크린리더와 전체 키보드 탐색, 실제 Workbench와의 사용자 교차 비교는 수동 검수 대상입니다. 25% 시간 단축이나 모든 학습자의 효과를 주장하지 않습니다.
- **비밀번호:** 이 빌드는 세션 메모리만 사용합니다. OS 보안 저장소에 영구 저장하는 옵션은 미구현입니다.
- **고급 세부 UI:** 구조 변경은 현재 메타데이터와 생성 DDL을 확인하는 흐름입니다. 완전한 변경 전후 스키마 차이 비교기, 복합 FK 편집기, 전체 인덱스 편집기는 후속 작업입니다. 일반 SQL로는 실행 가능합니다.
- **큰 전체 내보내기:** 보관 상한 밖의 전체 결과를 별도 스트림으로 디스크에 쓰는 기능은 미구현입니다. 전체 수신이 확인된 보관 결과만 전체로 내보냅니다.
- **도움말:** 포함한 기본 항목만 공식 문서 기반으로 작성했습니다. 모든 MySQL 함수·오류 코드를 포괄하지 않으며, 별칭 문맥을 확정하지 못하면 컬럼 도움말을 추측하지 않습니다.
- **복원·파일:** SQL·패널 복원을 지원하지만 재시작 후 프로젝트 폴더의 파일 권한 핸들은 다시 열어야 합니다. SQL 파일은 UTF-8만 지원하고 CSV는 별도로 CP949를 지원합니다.
- **배포:** 설치형·서명된 배포 패키지가 아닌 Windows 실행 폴더입니다. 폴더 전체를 함께 사용해야 합니다.

## 주요 수정 후 재검증

1. 드라이버가 변경 SQL에서 보내는 빈 필드 이벤트로 세션이 끊기는 문제를 수정했습니다.
2. 취소 요청이 정상 응답과 경합할 때 취소 성공으로 오표시하지 않도록 수정했습니다.
3. 완료 상태를 세션 상태 갱신보다 먼저 공개하던 경합을 수정하고 의도적으로 갱신을 지연시키는 회귀 검증을 추가했습니다.
4. 바이너리를 hex로 정규화하고, BIGINT·DECIMAL 비교에 JavaScript Number를 쓰지 않도록 했습니다.
5. CodeMirror 기본 Ctrl+Enter와 Electron 기본 Ctrl+A 단축키 충돌을 각각 수정했습니다.
6. CSV 패키지를 취약점 수정 버전으로 교체했습니다. 최종 설치 시 npm audit은 알려진 취약점 0개를 보고했습니다.

## 자동 시나리오 상세

단위 테스트 13개는 문장 경계·도움말 제외 범위·정밀 비교·CSV 파싱을 직접 검증합니다. 아래는 실제 DB 및 화면의 시나리오입니다.

| 시나리오                                                                           | 결과 |
| ---------------------------------------------------------------------------------- | ---- |
| terminal status waits for session finalization even when state refresh is delayed  | 통과 |
| provided schema: all seven tables and row counts match CSV                         | 통과 |
| metadata: Korean columns, composite primary key, zero invented FK, cache refresh   | 통과 |
| real Korean join, grouping and execution snapshot are preserved                    | 통과 |
| autocommit OFF, shared session state and rollback match actual data                | 통과 |
| direct START TRANSACTION and COMMIT update server-derived state                    | 통과 |
| DDL warns and implicit commit is visible                                           | 통과 |
| stored procedure script DELIMITER and multiple result sets execute                 | 통과 |
| script stops on error and marks later SQL unexecuted                               | 통과 |
| long-running query cancellation is confirmed by server; connection survives        | 통과 |
| large result is capped, streamed in pages and not mislabeled as complete           | 통과 |
| bigint, decimal, date, NULL, empty, binary and Korean survive rendering transport  | 통과 |
| safe edit previews SQL, applies with row lock, and does not mutate before approval | 통과 |
| optimistic conflict detects another session edit without overwriting it            | 통과 |
| manual-transaction GUI edit stays uncommitted and rollback restores source         | 통과 |
| CSV roundtrip uses provided customer rows and preserves NULL and Korean            | 통과 |
| CSV atomic duplicate failure rolls back entire import                              | 통과 |
| CSV chunk mode reports exact previously committed boundary                         | 통과 |
| EXPLAIN keeps MySQL raw columns and rows                                           | 통과 |
| local help query examples execute against supplied schema                          | 통과 |
| SQL mode changes and USE refresh actual session database                           | 통과 |
| history persists SQL only; profile persistence strips password                     | 통과 |
| connection loss is unknown, never auto-replayed                                    | 통과 |
| loopback API requires auth and rejects cross-origin calls                          | 통과 |
| TLS requires trust and verifies the server identity                                | 통과 |
| all provided CSV values reconcile with loaded MySQL rows                           | 통과 |
| cancel request with normal server response is never mislabeled cancelled           | 통과 |
| no-PK results refuse direct edit and real FK is reported only after DDL            | 통과 |
| sql_mode changed inside a script alters subsequent statement boundaries            | 통과 |
| view metadata and DDL remain readable without editable primary keys                | 통과 |
| non-transactional engines are explicitly rejected for GUI editing                  | 통과 |
| server conversion warnings are exposed rather than silently discarded              | 통과 |
| offline workspace renders editor, panels and Korean help                           | 통과 |
| connection form connects to actual fixture database                                | 통과 |
| current SQL execution returns fixture counts                                       | 통과 |
| object double-click, virtual result grid and metadata tabs                         | 통과 |
| filter, sort and read-only/edit cell detail                                        | 통과 |
| CSV export downloads 93 customer records                                           | 통과 |
| ERD reads seven actual tables without invented relationships                       | 통과 |
| running SQL allows editor input and confirms cancellation                          | 통과 |
| history loads SQL without executing it                                             | 통과 |
| light theme and 1366x768 layout render without page overflow                       | 통과 |
| drafts restore without database session or automatic execution                     | 통과 |
| CSV UI chooses file, maps headers, previews and imports supplied departments       | 통과 |
| SQL hover help opens, pins and does not use remote requests                        | 통과 |
| table hover displays real Korean metadata                                          | 통과 |
| autocommit controls agree with raw SQL transaction changes                         | 통과 |
| structure form generates concrete DDL that executes and refreshes metadata         | 통과 |
| format, find, comment, selected/current/all execution work in CodeMirror           | 통과 |
| independent session opens a separate SQL tab and session identifier                | 통과 |

## 출시 전 수동 검수 절차

1. Windows 11 기준 PC에서 브라우저와 개발 도구를 함께 실행한 상태로 이 앱과 Workbench를 동일 DB·동일 LIMIT·동일 초기 데이터로 비교합니다.
2. 연결 → 고객 테이블 찾기 → 컬럼 확인 → 선택 SQL 실행 → 오류 수정 → 결과 복사 → CSV 가져오기 → 셀 수정·롤백을 양쪽에서 수행합니다. 도구 사용 순서를 바꾸고 시간·오류·의도치 않은 커밋을 기록합니다.
3. 1만 줄 SQL에서 한글을 조합하며 자동완성·Enter·호버를 함께 사용합니다. 조합 누락, 포커스 이동, 입력 가로채기가 없어야 합니다.
4. 1366×768과 125%·150% 배율에서 핵심 버튼 접근, 결과 복사, 키보드 포커스를 확인합니다.
5. 로컬 DB 연결 끊김, 프로세스 종료, 재시작 뒤 초안과 세션 상태를 확인합니다. 이전 SQL이 자동 실행되면 실패입니다.
6. 메모리·시작·입력·탭 전환 목표와 위의 비교 사용성·정확성 조건을 모두 충족한 뒤 V1 출시 여부를 판정합니다.

공식 근거: [MySQL SLEEP의 중단 동작](https://dev.mysql.com/doc/refman/8.0/en/miscellaneous-functions.html), [MySQL 트랜잭션](https://dev.mysql.com/doc/refman/8.0/en/commit.html), [Electron 보안](https://www.electronjs.org/docs/latest/tutorial/security), [CodeMirror API](https://codemirror.net/docs/ref/). 구현 시 실제 설치 라이브러리 동작과 서버 응답을 함께 확인했습니다.
