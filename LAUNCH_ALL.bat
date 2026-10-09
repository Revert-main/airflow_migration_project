@echo off
title 🚀 Airflow Migration Master Launcher
set PROJECT_DIR=C:\Users\User\airflow_migration_project

echo ====================================================
echo    AIRFLOW MIGRATION MASTER LAUNCHER v2.0
echo ====================================================
echo.

:: 1. Check if project directory exists
if not exist "%PROJECT_DIR%" (
    echo [ERROR] Project directory not found at %PROJECT_DIR%
    pause
    exit /b
)

cd /d "%PROJECT_DIR%"

:: 2. Activate Virtual Environment
echo [1/3] Activating Virtual Environment...
if exist .venv\Scripts\activate (
    call .venv\Scripts\activate
    echo [OK] Environment activated.
) else (
    echo [ERROR] .venv not found. Please run 'pip install -e .' first.
    pause
    exit /b
)

:: 3. Refresh Project Index (Optional but recommended)
echo [2/3] Refreshing Project Index...
python index_project.py
echo [OK] Project indexed.

:: 4. Start the Server in a new window to keep this launcher open for logs
echo [3/3] Launching Local Control Panel at http://127.0.0.1:8000...
start "Airflow Migration Server" cmd /k "python auto_runner_server.py"

echo.
echo ====================================================
echo    SYSTEM IS NOW ONLINE!
echo    Console: http://127.0.0.1:8000
echo    Portal:  http://127.0.0.1
echo    Airflow: http://127.0.0.1:8081  (UI is running?)
echo ====================================================
echo.
echo You can now close this window or keep it open.
echo.
pause
