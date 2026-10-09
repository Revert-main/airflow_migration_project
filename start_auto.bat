@echo off
title Airflow Auto-Runner Server
cd /d "C:\Users\User\airflow_migration_project"
echo Activating Environment...
call .venv\Scripts\activate
echo Starting Local Control Panel at http://127.0.0.1:8000
python auto_runner_server.py
pause
