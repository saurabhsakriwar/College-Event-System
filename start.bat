@echo off
REM Double-click this file on Windows to install dependencies and start the API.
cd /d "%~dp0"
if not exist node_modules (
  echo Installing dependencies for the first run...
  call npm install
)
call npm start
pause
