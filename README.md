# 2-3 Astara DB Studio

MySQL 수업 중 SQL 명령어의 뜻을 자주 찾아보던 경험에서 시작한 Windows용 SQL 편집기입니다. ChatGPT·Codex와 함께 기능을 구현하고, 수업에서 직접 사용하며 불편과 오류를 기록했습니다. 편집기에서 SQL을 선택하면 한국어 도움말을 읽고, 연결한 MySQL에서 쿼리 결과를 확인할 수 있습니다. [화면과 사용법을 담은 설명서](output/pdf/Astara_DB_Studio_사용설명서.pdf)

## 선택한 한 행만 바뀌었는지 어떻게 확인했나

0.5.2 검수에서는 특정 SQL 모드에서 셀을 편집할 때 다른 행이 바뀔 수 있는 문제를 다뤘습니다. 값이 SQL로 전달되는 방식을 수정한 뒤, 기본 모드와 `NO_BACKSLASH_ESCAPES`에서 따옴표·역슬래시가 포함된 값을 넣어 선택한 행만 바뀌는지 확인했습니다. [수정과 재검수 기록](docs/RELEASE_FIXES_0.5.2.md)

후속 0.5.3에서는 단위·통합·실제 MySQL 검사 99개가 통과했습니다. 각 실행 환경과 확인 범위는 [0.5.3 검수 보고서](docs/RELEASE_REVIEW_0.5.3.md)에 기록했습니다.

<details>
<summary>버전별 변경 기록 · 0.2.0~0.5.5</summary>

[전체 패치·버전 이력](CHANGELOG.md) · [Git·릴리즈 관리](docs/GIT_RELEASE_GUIDE.md) · [사용 설명서 PDF](output/pdf/Astara_DB_Studio_사용설명서.pdf)

Git 최초 등록은 현재 0.5.5 소스의 스냅샷입니다. 이전 버전의 변경 과정은 문서로 보존했습니다. 원시 검수 자료와 사용자 제공 데이터는 업로드하지 않으며, 통합 검수 데이터 준비는 [fixtures 안내](fixtures/README.md)를 참고하세요.

**현재 버전: 0.5.5.** SQL 명령어·함수·자료형별 색상과 중첩 괄호 색상을 추가했습니다. [사용 방법과 검수](docs/SQL_COLORS.md). 이전 안정성 수정은 [0.5.3 반복 리뷰 보고서](docs/RELEASE_REVIEW_0.5.3.md)를 확인하세요.

0.5.2: 1차 릴리즈 전 리뷰에서 확인한 5건을 수정했습니다. 변경 내용과 재검수 결과는 [패치 보고서](docs/RELEASE_FIXES_0.5.2.md)를 확인하세요. [0.5.1 리뷰](docs/FIRST_RELEASE_REVIEW_0.5.1.md)는 수정 전 기록입니다.

0.5.1: ChatGPT 로그인 후 질문 전송 실패 수정. 실제 로그인 계정으로 답변 수신 검증. [원인과 수정](docs/CODEX_CONNECTION_FIX.md).

0.5.0: ChatGPT 계정(Codex) 연결 선택 기능, MySQL 연결 후 SQL 검사 누락 수정. [사용 방법과 검수 범위](docs/CHATGPT_ACCOUNT.md).

0.4.0: 실행 전 MySQL 문법 검사, 오류 밑줄·줄 표시와 한국어 안내. [사용 안내와 검수 범위](docs/SQL_CHECKER.md).

0.3.3: 도움말에서 명령어·한국어 뜻·오타 검색. [사용 안내](docs/HELP_SEARCH.md).

0.3.2: SQL 입문자용 한국어 사전 설명. [번역 범위와 검수](docs/SQL_HELP_KOREAN.md).

0.3.1: 용어 사전 확장, 여러 줄 구문 인식, 드래그 선택 팝업. [설명과 검수](docs/SQL_HELP_PATCH.md).

0.3.0: AI 질문에 행 데이터 없이 선택한 DB 구조를 첨부할 수 있습니다. [구조 첨부 안내](docs/AI_SCHEMA_CONTEXT.md).

0.2.1: 연결 관리에서 새 연결을 활성 SQL 탭에 적용합니다. [연결 전환 수정 안내](docs/CONNECTION_SWITCH_PATCH.md).

0.2.0: 상단 설정에서 OpenAI API 키를 등록하고, 쿼리창 우클릭으로 SQL을 첨부해 질문할 수 있습니다. [AI 질문 사용 안내와 검증 범위](docs/AI_QUESTIONS.md).

개인용 설치 파일과 서명 배포 경로를 분리했습니다. [최종 검수 보고서](docs/FINAL_REVIEW.md)와 [Windows 실행 정책 안내](docs/WINDOWS_BLOCKING.md)를 확인하세요.

최신 편의성 패치: [환경 복원·암호화 자동 연결·탭 관리 안내](docs/CONVENIENCE_PATCH.md). 아래 초기 검수 빌드의 비밀번호 메모리 전용 설명은 자동 연결 저장을 선택하지 않은 경우에 해당합니다.

</details>

실제 MySQL에 연결하는 Windows 데스크톱 SQL IDE입니다. 한국어 로컬 도움말, 실행 세션과 트랜잭션 표시, 가상화 결과 그리드, 안전한 셀 편집, CSV 가져오기·내보내기, 읽기 중심 ERD를 제공합니다.

**현재 버전은 0.5.5입니다.** 최신 변경은 [SQL 색상 패치](docs/SQL_COLORS.md), 이전 전체 검수는 [반복 리뷰 보고서](docs/RELEASE_REVIEW_0.5.3.md), 초기 기획과 구현 범위의 차이는 [검수 보고서](docs/VERIFICATION.md)에 구분했습니다.

## 실행

- 설치 파일은 `release/installer/`에 생성합니다. 설치 후 시작 메뉴의 Astara DB Studio를 실행합니다.
- 프로젝트의 `Astara 시작.cmd`는 프로젝트 내 환경을 사용하는 폴더 실행 경로입니다.
- 직접 실행 파일을 실행해도 됩니다. CMD 실행기는 프로젝트의 `.local/desktop`에 설정을 저장하고, 실행 파일 직접 실행은 Windows 사용자 앱 데이터 폴더를 사용합니다.
- 연결 관리에서 자신의 MySQL 정보를 입력합니다. 자동 연결 저장을 선택하면 다음 시작에 마지막 연결을 복원합니다. DB를 자동 초기화하지 않습니다.
- 검수 데이터를 보려면 아래 전용 서버를 사용합니다.

| 검수용 연결 항목 | 값                               |
| ---------------- | -------------------------------- |
| Host             | `127.0.0.1`                      |
| Port             | `3308`                           |
| 사용자           | `root`                           |
| 비밀번호         | 빈 값 — 로컬 전용 임시 검수 서버 |
| DB               | `astara_validation`              |
| 검증 서버        | MySQL `8.0.17`                   |

`3308` 서버는 이 프로젝트의 `.local/mysql-data`에만 데이터를 저장하며 로컬 루프백에 바인딩합니다. 기존 `MySQL80` 서비스 및 기존 `HYUNDAI` 데이터베이스와 분리했습니다. 이 임시 설정을 원격·운영 서버용으로 사용하지 마세요.

서버가 꺼져 있다면 PowerShell에서 다음을 실행합니다. MySQL 실행 파일이 다른 위치에 있으면 `-MySQLBinary`로 지정합니다.

```powershell
.\scripts\start-validation.ps1
```

검수 데이터를 처음 만들거나 검수 DB만 초기화할 때:

```powershell
npm ci
npm run fixtures
```

`fixtures` 명령은 서버의 실제 데이터 경로가 이 프로젝트의 `.local/mysql-data`인지 확인한 뒤 **`astara_validation`만 초기화**합니다. 원본 SQL의 `DROP DATABASE HYUNDAI`는 실행하지 않습니다. 원본 파일들은 수정하지 않습니다. 검수 서버 종료 명령은 `node scripts/stop-validation.mjs`입니다.

## 기본 작업

1. 연결을 선택합니다. 상단의 DB·세션 번호·자동 커밋 상태를 확인합니다.
2. SQL을 입력하고 **Ctrl+Enter**로 현재 문장 또는 선택 영역을 실행합니다. 전체 실행은 별도 버튼입니다. 실행 범위는 에디터에 표시되며 실행 시점 SQL이 결과에 보관됩니다.
3. 테이블은 한 번 클릭해 선택하고, 더블클릭 또는 행 오른쪽 열기 표시로 작업 탭을 엽니다. 데이터 미리보기는 명시된 `LIMIT 500` SQL을 실행합니다.
4. 결과에서 셀 또는 드래그 영역을 선택해 Ctrl+C로 복사합니다. 헤더 클릭은 수신 데이터 정렬, 필터는 현재 수신 데이터 검색입니다. 헤더 경계로 너비를 바꿀 수 있습니다.
5. 기본 키가 있는 InnoDB 테이블의 셀을 더블클릭하면 변경 SQL을 검토할 수 있습니다. SQL 미리보기만으로 DB는 바뀌지 않습니다. DB 적용 시 원본과의 충돌을 검사하며, 자동 커밋 OFF이면 COMMIT이 추가로 필요합니다.
6. CSV 가져오기는 인코딩·구분자·컬럼 매핑·NULL 정책을 확인하고 검증한 뒤 실행합니다. 전체 원자적 반영 또는 200행 단위 COMMIT을 선택할 수 있습니다.
7. SQL의 키워드·함수·테이블·확인 가능한 컬럼에 마우스를 머무르면 도움말이 나타납니다. 팝업을 패널에 고정할 수 있고, Ctrl+Shift+H로 기본 SQL 도움말을 호출할 수 있습니다.

SQL 파일은 UTF-8로 열고 저장합니다. Windows 데스크톱에서는 Ctrl+O, Ctrl+S와 실제 파일 저장을 지원합니다. Ctrl+Shift+O는 프로젝트 SQL 폴더를 엽니다. 프로젝트 선택은 파일 접근 허용이며, 파일을 선택하거나 초안을 복원해도 SQL을 자동 실행하지 않습니다. 새 세션은 기존 탭과 독립된 DB 연결을 사용합니다.

현재 실행 세션을 공유하는 탭들은 같은 트랜잭션을 사용합니다. 탐색용 DB 선택과 실행 DB는 구분됩니다. 필요하면 상단의 **탐색 DB를 실행 DB로 설정**으로 `USE`를 명시 실행합니다.

## 저장·보안

- 일반 연결 프로필에는 비밀번호를 저장하지 않습니다. 자동 연결을 선택한 경우 마지막 연결 한 개의 접속 정보를 Windows 계정에 암호화해 저장하며, 설정에서 삭제할 수 있습니다.
- TLS를 켜면 인증서 체인과 서버 신원을 검증합니다. 사설 CA는 PEM을 입력합니다. 검증 실패 시 자동으로 TLS를 끄지 않습니다.
- 프로필·설정·히스토리는 로컬 JSON에 원자적으로 저장합니다. 히스토리는 연결별로 끌 수 있으며, 보관 기간 설정·전체 삭제를 제공합니다.
- SQL 초안·탭·패널 배치·글자 크기·테마는 로컬에 복원합니다. DB 트랜잭션, 임시 테이블, 결과 데이터는 재시작 후 복원하지 않습니다.
- 앱 API는 루프백에만 바인딩하고 실행별 임의 토큰을 확인합니다. Electron의 Node integration을 끄고 context isolation과 renderer sandbox를 유지합니다.
- 결과와 도움말을 HTML로 해석하지 않습니다. 기본 작업 및 도움말에는 인터넷·AI·회원가입이 필요하지 않습니다. 공식 문서 링크만 사용자가 클릭할 때 외부 브라우저로 엽니다.

## 구현 상한

| 항목              | 현재 설정                        |
| ----------------- | -------------------------------- |
| 실행 세션         | 최대 8개                         |
| 한 스크립트       | 최대 100문장                     |
| 한 작업 결과 보관 | 최대 20,000행 또는 16MiB         |
| 백엔드 결과 작업  | 최근 최대 12개                   |
| 화면 결과 보관    | 최대 6개 작업 / 48MiB 예산       |
| CSV 입력          | 최대 8MiB / 50,000레코드         |
| SQL 파일          | 데스크톱 최대 5MiB               |
| 프로젝트 탐색     | 최대 200개 SQL 파일 / 하위 6단계 |

한도를 넘는 조회는 원본 SQL에 LIMIT을 삽입하지 않고 서버에 취소를 요청합니다. 보관한 부분만 표시하고 전체 행 수를 확정하지 않습니다. 현재 내보내기는 보관 중인 결과를 대상으로 하므로 상한보다 큰 전체 결과를 디스크로 직접 스트리밍하는 기능은 없습니다.

## 개발·검수 재현

구현은 Electron + React/TypeScript + CodeMirror 6 + Node/mysql2입니다. 원래 권장된 Tauri/Rust 대신 현재 환경에서 빌드 가능한 조합을 선택했으며, 메모리 목표 미달로 프레임워크의 최종 채택은 유보합니다.

```powershell
npm ci
npm run build
npm start
npm test
npm run test:integration
npm run test:ui
npm run test:workflows
npm run test:desktop
node scripts/performance.mjs
npm run package
```

통합 검수는 제공된 스키마와 CSV를 바탕으로 전용 DB를 초기화합니다. UI 테스트는 설치된 Chrome을 사용하며, 네이티브 검수는 Electron 실행이 가능한 일반 Windows 환경이 필요합니다. TLS 성공 테스트는 `.local/tls/server-cert.pem` 검수 인증서를 사용합니다. 인증서가 없으면 별도로 준비하거나 해당 전용 TLS 환경을 먼저 구성해야 합니다.

관련 결과는 `artifacts/fixtures.json`, `integration-results.json`, `ui-results.json`, `ui-workflows.json`, `desktop-results.json`, `performance.json`에 기록됩니다.

---

[← 2-2 SQL 문제 풀이](https://github.com/wjsworud1025/programmers_test) · [전체 학습 경로](https://github.com/wjsworud1025/wjsworud1025#학습-경로) · [다음 → 2-4 현답의 DB 설계](https://github.com/wjsworud1025/Hyundap)
