@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js 20 or later is required.
  echo Download: https://nodejs.org/
  pause
  exit /b 1
)
echo WIDE ROOM - local photo editor
echo Open the Local URL printed below in your browser.
echo Press Ctrl+C to stop.
node server.mjs
if errorlevel 1 pause
endlocal
