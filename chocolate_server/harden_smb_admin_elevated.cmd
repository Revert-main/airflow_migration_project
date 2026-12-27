@echo off
:: Run SMB hardening as Administrator (UAC prompt).
setlocal
set "SCRIPT=%~dp0harden_smb_admin.ps1"
if not exist "%SCRIPT%" set "SCRIPT=C:\Users\User\airflow_migration_project\chocolate_server\harden_smb_admin.ps1"
echo.
echo [SMB Hardening] Requesting Administrator elevation...
echo Script: %SCRIPT%
echo.
powershell -NoProfile -ExecutionPolicy Bypass -Command "Start-Process PowerShell -Verb RunAs -Wait -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-NoExit','-File','%SCRIPT%')"
echo.
echo Done (review the elevated window output / %TEMP%\smb_harden_result.json).
pause
