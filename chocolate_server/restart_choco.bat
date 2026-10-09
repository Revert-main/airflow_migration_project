@echo off
REM Chocolate portal restart - all real work lives in restart_choco.ps1
REM (see that file for why cmd redirection cannot be trusted here).
cd /d "%~dp0"
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0restart_choco.ps1"
exit /b %ERRORLEVEL%
