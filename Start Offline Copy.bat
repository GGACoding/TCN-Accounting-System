@echo off
setlocal
title TCN Accounting System - OFFLINE COPY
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
set PORT=3100
set OFFLINE_MODE=1
set DATA_DIR=%~dp0offline-data
if not exist "%DATA_DIR%" mkdir "%DATA_DIR%"
echo.
echo OFFLINE COPY of the TCN Accounting System
echo -----------------------------------------
echo First time: choose the file you took from the online system, then sign in with your usual login.
echo When you are done: open Setup, Offline copy, and choose "Return to the online system".
echo.
echo IMPORTANT: Do not delete the offline-data folder until the return file has been checked in online.
echo Keep this window open while you work. Close it to stop.
echo.
start "" /min cmd /c "timeout /t 3 >nul & start http://localhost:%PORT%"
node server.js
pause
