# 로컬 검수 데이터 준비

사용자가 제공한 CSV와 원본 SQL은 Git에 포함하지 않습니다. 통합 검수를 실행하려면 사용 권한이 있는 다음 파일을 이 폴더에 준비하세요.

- schema-original.sql
- customer_workbench.csv
- department_workbench.csv
- employee_workbench.csv
- mileagegrade_workbench.csv
- order_workbench.csv
- orderdetail_workbench.csv
- product_workbench.csv

`scripts/start-validation.ps1`로 프로젝트 전용 MySQL을 준비한 뒤 `npm run fixtures`를 실행합니다. 실제 데이터 경로가 `.local/mysql-data`인지 검증하고 `astara_validation`만 초기화합니다. 파일을 준비하지 않은 상태에서는 데이터 의존 검수가 실행되지 않습니다. 일반 소스 빌드에는 이 데이터가 필요하지 않습니다.
