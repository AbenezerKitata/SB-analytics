@echo off
cd /d "%~dp0"
echo Running install-and-generate.ps1 - full output will be saved to install-log.txt
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0install-and-generate.ps1" > "%~dp0install-log.txt" 2>&1
set EXITCODE=%ERRORLEVEL%
echo. >> "%~dp0install-log.txt"
echo ==== Exit code: %EXITCODE% ==== >> "%~dp0install-log.txt"
echo.
echo Log saved to: %~dp0install-log.txt
echo Opening it in Notepad. Tell Claude: "read install-log.txt"
notepad "%~dp0install-log.txt"
pause
