param([string]$MySQLBinary = 'C:\mysql\bin\mysqld.exe', [int]$Port = 3308)
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$dataPath = Join-Path $projectRoot '.local\mysql-data'
$logPath = Join-Path $projectRoot '.local\mysql.log'
$basePath = Split-Path -Parent (Split-Path -Parent $MySQLBinary)
if (-not (Test-Path -LiteralPath $MySQLBinary)) { throw "MySQL 실행 파일이 없습니다: $MySQLBinary" }
New-Item -ItemType Directory -Force -Path $dataPath | Out-Null
if (-not (Test-Path -LiteralPath (Join-Path $dataPath 'mysql'))) {
  & $MySQLBinary --no-defaults --initialize-insecure "--basedir=$basePath" "--datadir=$dataPath" --console
  if ($LASTEXITCODE -ne 0) { throw '검수 서버 초기화 실패' }
}
$arguments = @('--no-defaults', "--basedir=$basePath", "--datadir=$dataPath", "--port=$Port", '--bind-address=127.0.0.1', '--mysqlx=OFF', "--log-error=$logPath")
$certificate = Join-Path $projectRoot '.local\tls\server-cert.pem'
$privateKey = Join-Path $projectRoot '.local\tls\server-key.pem'
if ((Test-Path -LiteralPath $certificate) -and (Test-Path -LiteralPath $privateKey)) { $arguments += @("--ssl-ca=$certificate", "--ssl-cert=$certificate", "--ssl-key=$privateKey") }
$quotedArguments = $arguments | ForEach-Object { '"' + $_ + '"' }
$process = Start-Process -FilePath $MySQLBinary -ArgumentList $quotedArguments -WindowStyle Hidden -PassThru
Write-Output "검수 서버 시작 요청: PID $($process.Id), 127.0.0.1:$Port. 준비 여부는 .local/mysql.log에서 확인하세요."
