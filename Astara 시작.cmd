@echo off
setlocal
cd /d "%~dp0"
set "ASTARA_PACKAGE=%~dp0release\installer\win-unpacked"
if not exist "%ASTARA_PACKAGE%\Astara DB Studio.exe" (
  echo Astara executable is missing. Keep the complete application folder.
  pause
  exit /b 1
)
start "" "%ASTARA_PACKAGE%\Astara DB Studio.exe" "--astara-data=%~dp0.local\desktop"
