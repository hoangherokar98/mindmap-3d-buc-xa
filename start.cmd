@echo off
setlocal
where node.exe >nul 2>&1
if errorlevel 1 (
  echo Khong tim thay Node.js. Cai Node.js 18 tro len, sau do mo lai start.cmd.
  pause
  exit /b 1
)
node.exe "%~dp0serve.mjs" --open
if not errorlevel 1 exit /b 0
set "MINDMAP_START_ERROR=%errorlevel%"
pause
exit /b %MINDMAP_START_ERROR%
