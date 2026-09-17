param([Parameter(Mandatory=$true)][string]$PackagePath, [string]$ReportPath)
$ErrorActionPreference = 'Stop'
try {
  $packageRoot = (Resolve-Path -LiteralPath $PackagePath).Path
  $entry = Join-Path $packageRoot 'Astara DB Studio.exe'
  if (-not (Test-Path -LiteralPath $entry -PathType Leaf)) { throw 'Astara executable is missing.' }
  $files = @(Get-ChildItem -LiteralPath $packageRoot -Recurse -File | Where-Object { $_.Extension -in '.exe', '.dll', '.node' })
  $results = @($files | ForEach-Object {
    $signature = Get-AuthenticodeSignature -LiteralPath $_.FullName
    [pscustomobject]@{
      file = $_.FullName.Substring($packageRoot.Length + 1)
      sha256 = (Get-FileHash -LiteralPath $_.FullName -Algorithm SHA256).Hash
      status = [string]$signature.Status
      signer = if ($signature.SignerCertificate) { $signature.SignerCertificate.Subject } else { $null }
    }
  })
  $failed = @($results | Where-Object { $_.status -ne 'Valid' })
  $report = [pscustomobject]@{
    at = (Get-Date).ToUniversalTime().ToString('o')
    signatureCheckPassed = ($failed.Count -eq 0)
    policyApprovalVerified = $false
    note = 'A valid signature does not guarantee App Control policy approval.'
    files = $results
  }
  if ($ReportPath) { $report | ConvertTo-Json -Depth 6 | Set-Content -LiteralPath $ReportPath -Encoding UTF8 }
  if ($failed.Count) {
    Write-Host 'Launch prevented: unsigned or invalidly signed executable modules.'
    $failed | Format-Table file,status -AutoSize | Out-Host
    Write-Host 'Use a release signed by a publisher trusted by your Windows App Control policy.'
    Write-Host 'No app process was started. Windows security settings were not changed.'
    exit 20
  }
  Write-Host ('Signature checks passed for {0} modules. App Control approval is still required.' -f $files.Count)
  exit 0
} catch { Write-Host ('Package check failed: ' + $_.Exception.Message); exit 21 }
