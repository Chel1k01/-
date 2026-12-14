@echo off
setlocal
set "TOOLS=%~dp0application\.devtools"
if not exist "%TOOLS%\node\node.exe" set "TOOLS=%~dp0..\application\.devtools"
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0start-local.ps1" -CatalogFixture -ToolsRoot "%TOOLS%"
if errorlevel 1 pause
