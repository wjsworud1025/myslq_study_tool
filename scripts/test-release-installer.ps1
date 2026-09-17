param([switch]$Clean)
$ErrorActionPreference = 'Stop'
$workspaceRoot = (Resolve-Path -LiteralPath (Join-Path $PSScriptRoot '..')).Path
$version = (Get-Content -Raw (Join-Path $workspaceRoot 'package.json') | ConvertFrom-Json).version
$testFolder = if ($Clean) { ".local\release-clean-install-$version" } else { ".local\release-install-$version" }
$installDirectory = [IO.Path]::GetFullPath((Join-Path $workspaceRoot $testFolder))
if (-not $installDirectory.StartsWith($workspaceRoot + '\', [StringComparison]::OrdinalIgnoreCase)) { throw 'Install target is outside workspace' }
$registryPaths = @('HKCU:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\Microsoft\Windows\CurrentVersion\Uninstall\*','HKLM:\Software\WOW6432Node\Microsoft\Windows\CurrentVersion\Uninstall\*')
$existing = @(Get-ItemProperty $registryPaths -ErrorAction SilentlyContinue | Where-Object { $_.DisplayName -like '*Astara*' })
if ($existing.Count) { throw 'An existing Astara installation is registered. Refusing to replace it.' }
if (Test-Path -LiteralPath $installDirectory) { throw 'Test install directory already exists. Refusing to overwrite it.' }
if (Get-Process -Name 'Astara DB Studio' -ErrorAction SilentlyContinue) { throw 'Astara is running. No processes were stopped.' }
$report = [ordered]@{ at = (Get-Date).ToUniversalTime().ToString('o'); target = $installDirectory; kind = $(if($Clean){'clean-install'}else{'update'}) }
$links = @((Join-Path ([Environment]::GetFolderPath('Desktop')) 'Astara DB Studio.lnk'),(Join-Path ([Environment]::GetFolderPath('Programs')) 'Astara DB Studio.lnk'))
$backups = @{}
foreach ($link in $links) { if (Test-Path -LiteralPath $link) { $backups[$link] = [IO.File]::ReadAllBytes($link) } }
$uninstaller = Join-Path $installDirectory 'Uninstall Astara DB Studio.exe'
try {
  $oldInstaller = Join-Path $workspaceRoot 'release\installer\Astara-DB-Studio-Setup-0.5.2-x64.exe'
  $newInstaller = Join-Path $workspaceRoot "release\installer\Astara-DB-Studio-Setup-$version-x64.exe"
  if ($Clean) { $oldInstaller = $newInstaller }
  $exe = Join-Path $installDirectory 'Astara DB Studio.exe'
  $process = Start-Process -FilePath $oldInstaller -ArgumentList @('/S',"/D=$installDirectory") -WindowStyle Hidden -Wait -PassThru
  $report.oldInstallExit = $process.ExitCode
  if ($process.ExitCode -ne 0 -or -not (Test-Path -LiteralPath $exe)) { throw 'Old installation failed' }
  & node (Join-Path $PSScriptRoot 'installer-state-test.mjs') seed $exe
  if ($LASTEXITCODE -ne 0) { throw 'Seed launch failed' }
  if (-not $Clean) {
    $process = Start-Process -FilePath $newInstaller -ArgumentList @('/S',"/D=$installDirectory") -WindowStyle Hidden -Wait -PassThru
    $report.updateExit = $process.ExitCode
    if ($process.ExitCode -ne 0) { throw 'Update failed' }
  }
  $sourceHash = (Get-FileHash -LiteralPath (Join-Path $workspaceRoot 'release\installer\win-unpacked\resources\app.asar')).Hash
  $installedHash = (Get-FileHash -LiteralPath (Join-Path $installDirectory 'resources\app.asar')).Hash
  if ($sourceHash -ne $installedHash) { throw 'Installed app differs from tested package' }
  $report.installedSourceMatches = $true
  $installedManual = Join-Path $installDirectory 'resources\Astara_User_Manual.pdf'
  $packagedManual = Join-Path $workspaceRoot 'release\installer\win-unpacked\resources\Astara_User_Manual.pdf'
  if (-not (Test-Path -LiteralPath $installedManual) -or -not (Test-Path -LiteralPath $packagedManual)) { throw 'Manual file missing' }
  $report.installedManualHash = (Get-FileHash -LiteralPath $installedManual).Hash
  $report.packagedManualHash = (Get-FileHash -LiteralPath $packagedManual).Hash
  $report.manualMatches = $report.installedManualHash -eq $report.packagedManualHash
  if (-not $report.manualMatches) { throw 'Installed manual differs' }
  & node (Join-Path $PSScriptRoot 'installer-state-test.mjs') verify $exe
  if ($LASTEXITCODE -ne 0) { throw 'Updated launch failed' }
  $report.draftPreservedWithoutExecution = $true
  & node (Join-Path $PSScriptRoot 'desktop-test.mjs') $exe
  if ($LASTEXITCODE -ne 0) { throw 'Installed native file test failed' }
  $report.installedNativeFilesPassed = $true
} finally {
  if (Test-Path -LiteralPath $uninstaller) {
    $process = Start-Process -FilePath $uninstaller -ArgumentList '/S' -WindowStyle Hidden -Wait -PassThru
    $report.uninstallExit = $process.ExitCode
    $report.executableRemoved = -not (Test-Path -LiteralPath (Join-Path $installDirectory 'Astara DB Studio.exe'))
  }
  foreach ($link in $backups.Keys) { [IO.File]::WriteAllBytes($link,$backups[$link]) }
  $reportName = if($Clean){'installer-clean.json'}else{'installer.json'}
  $report | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $workspaceRoot ("artifacts\release-$version\"+$reportName)) -Encoding UTF8
}
if ($report.uninstallExit -ne 0 -or -not $report.executableRemoved) { throw 'Uninstallation did not finish' }
$report | ConvertTo-Json
