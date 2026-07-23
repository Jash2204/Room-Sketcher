@echo off
REM ── RoomSketcher launcher ─────────────────────────────────────────────
REM Installs dependencies on first run, then starts the dev server and
REM opens the app in your default browser.

setlocal
cd /d "%~dp0"

where node >nul 2>nul
if errorlevel 1 (
  echo Node.js was not found on your PATH.
  echo Please install Node 20.19+ from https://nodejs.org and run this again.
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo Installing dependencies ^(first run only^)...
  call npm install
  if errorlevel 1 (
    echo npm install failed.
    pause
    exit /b 1
  )
)

echo Starting RoomSketcher on http://localhost:5173 ...
start "" "http://localhost:5173"
call npm run dev

endlocal
