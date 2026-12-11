@echo off
setlocal
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1" -WithStore %*
set "result=%errorlevel%"
if not "%result%"=="0" pause
exit /b %result%
