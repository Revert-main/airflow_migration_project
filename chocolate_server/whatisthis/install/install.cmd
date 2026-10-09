@echo off
REM whatisthis - install as a Windows service (auto start)
powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0install.ps1"
pause
