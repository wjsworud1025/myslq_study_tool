# Windows 실행 정책과 개인용 배포

2026-09-15 갱신. 이전 CodeIntegrity 3033·3077 로그는 서명 수준 및 App Control 정책 차단을 기록했습니다. EXE뿐 아니라 Electron DLL도 미서명으로 차단되었습니다. 이 기록은 악성코드 판정의 증거가 아닙니다.

이후 사용자가 개인 PC의 Smart App Control을 직접 끈 뒤 앱이 시작되는 것을 확인했습니다. 당시의 “서명 배포본이 없으면 실행 중단” 문구는 현재 개인용 실행기의 동작을 설명하지 않습니다. 이번 검수에서는 Windows 보안 설정이나 제외 목록을 변경하지 않았습니다.

- npm run package: 개인용 NSIS 설치 파일. 인증서 없이 생성하며 아이콘과 제품 정보는 정상 적용합니다. 출력은 release/installer입니다.
- npm run package:signed: 인증서가 준비된 환경용 기존 서명 필수 경로. 현재 PC에는 적합한 코드 서명 인증서가 없어 이번 판정에서 제외합니다.

개인용 설치본은 다른 PC의 Smart App Control, 조직 정책, SmartScreen에서 경고 또는 차단될 수 있습니다. 특정 PC의 정책 승인이나 신뢰 가능한 코드 서명은 별도 배포 조건입니다. 파일 이름 변경이나 보안 제외를 예방책으로 사용하지 않습니다.

과거 증거는 artifacts/windows-signatures-observed.json과 artifacts/windows-code-integrity.json에 보관합니다. 과거 release-guard-test.json은 당시 실행 중단 정책의 기록이며 현재 배포 판정에 사용하지 않습니다. 최신 결과는 docs/FINAL_REVIEW.md를 확인하세요.
