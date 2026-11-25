@echo off
title Sara Infinity Bot Launcher
echo 🌟 Starting Sara Infinity (Ultra Intelligence Edition)...
cd /d "F:\Users\User\airflow_migration_project"

:: Check if .venv exists and use it, otherwise use global python
if exist ".venv\Scripts\python.exe" (
    echo [INFO] Using Virtual Environment (.venv)
    ".venv\Scripts\python.exe" sara_infinity_bot.py
) else (
    echo [INFO] Using Global Python
    python sara_infinity_bot.py
)

if %ERRORLEVEL% neq 0 (
    echo.
    echo ❌ Error: Sara failed to start. Please check if Python is installed.
)
pause
