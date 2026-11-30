@echo off
setlocal
title TCN Accounting System - sample
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is not installed on this computer.
  echo Install the LTS version from https://nodejs.org ^(version 22.13 or newer^), then run this file again.
  pause
  exit /b 1
)
for /f "tokens=1,2 delims=." %%a in ('node -p "process.versions.node"') do set NV_MAJOR=%%a& set NV_MINOR=%%b
if %NV_MAJOR% LSS 22 (echo Node.js %NV_MAJOR% is too old. Please install version 22.13 or newer. & pause & exit /b 1)
set HOST=127.0.0.1
set PORT=3000
set SAMPLE_MODE=1
set DATA_DIR=%~dp0sample-data
echo.
echo Starting the sample. Your browser will open in a moment.
echo Sign in with one of the sample accounts shown on the login screen.
echo Sample data is kept in the sample-data folder. Delete that folder to start fresh.
echo Close this window to stop the sample.
echo.
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:%PORT%"
node server.js
pause
