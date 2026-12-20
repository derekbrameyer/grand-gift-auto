@echo off
setlocal
title GGA6 White Elephant
cd /d "%~dp0"

rem Release zips bring their own Node in runtime\. A git checkout uses the installed one.
set "NODE=node"
if exist "runtime\node.exe" set "NODE=%~dp0runtime\node.exe"
if "%NODE%"=="node" (
  where node >nul 2>nul
  if errorlevel 1 (
    echo.
    echo   Node.js isn't installed, and this copy doesn't include it.
    echo   Easiest fix: download the Windows zip from the Releases page, which needs nothing else.
    echo   Or install the LTS version from nodejs.org, then double-click this file again.
    echo.
    start "" "https://nodejs.org/en/download"
    pause
    exit /b 1
  )
)

if not exist "node_modules\" (
  echo   First run: setting things up. This takes a minute...
  call npm install --omit=dev --no-audit --no-fund
  if errorlevel 1 (
    echo.
    echo   Setup failed. Check your internet connection and try again.
    pause
    exit /b 1
  )
)

echo   Starting GGA6. The TV screen opens in your browser in a moment.
echo   Keep this window open during the party. Close it to stop the app.
start "" cmd /c "timeout /t 3 /nobreak >nul & start "" http://localhost:3000/tv?host=1"
"%NODE%" server\index.js
pause
