param([string]$OpenSSL = 'C:\Program Files\Git\usr\bin\openssl.exe')
$ErrorActionPreference = 'Stop'
$projectRoot = Split-Path -Parent $PSScriptRoot
$tlsDirectory = Join-Path $projectRoot '.local\tls'
if (-not (Test-Path -LiteralPath $OpenSSL)) { throw "OpenSSL 경로를 지정하세요: -OpenSSL <path>" }
New-Item -ItemType Directory -Force -Path $tlsDirectory | Out-Null
& $OpenSSL req -x509 -newkey rsa:2048 -nodes -keyout (Join-Path $tlsDirectory 'server-key.pem') -out (Join-Path $tlsDirectory 'server-cert.pem') -days 30 -subj '/CN=localhost' -addext 'subjectAltName=DNS:localhost,IP:127.0.0.1'
if ($LASTEXITCODE -ne 0) { throw '검수 인증서 생성 실패' }
Write-Output '로컬 검수 인증서를 생성했습니다. 검수 MySQL 서버를 재시작하면 적용됩니다.'
