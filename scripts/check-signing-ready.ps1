$ErrorActionPreference = 'Stop'
if ($env:WIN_CSC_LINK -or $env:CSC_LINK) { Write-Host 'Signing source configured; builder will validate it.'; exit 0 }
$certificates = @(Get-ChildItem Cert:\CurrentUser\My,Cert:\LocalMachine\My -CodeSigningCert -ErrorAction SilentlyContinue | Where-Object { $_.HasPrivateKey -and $_.NotAfter -gt (Get-Date) -and $_.NotBefore -lt (Get-Date) })
if ($certificates.Count -gt 0) { Write-Host 'Code-signing certificate available; builder will validate it.'; exit 0 }
Write-Host 'Release stopped before packaging: no code-signing credential is configured.'
Write-Host 'Configure an authorized code-signing certificate through CSC_LINK / WIN_CSC_LINK or the Windows certificate store.'
Write-Host 'Do not put certificate passwords in source files. This does not alter Windows policy.'
exit 20
