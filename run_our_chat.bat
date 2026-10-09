@echo off
rem Double-click runner for our_chat !commands
powershell -NoProfile -ExecutionPolicy Bypass -File "%~dp0run_our_chat.ps1" %*
if errorlevel 1 pause
