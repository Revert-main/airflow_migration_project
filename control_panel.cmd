@echo off
setlocal
title Airflow Migration Control Panel
cd /d "%~dp0"

set "PY="
where python >nul 2>nul && set "PY=python"
if not defined PY (
    where py >nul 2>nul && set "PY=py -3"
)
if not defined PY (
    echo Python not found on PATH.
    pause
    exit /b 1
)

echo Starting control panel on http://127.0.0.1:8000
start "Airflow Migration Control Panel" /min %PY% auto_runner_server.py
endlocal
