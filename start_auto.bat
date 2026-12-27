@echo off
title Airflow Auto-Runner Server
rem Self-locating (2026-12-25): %~dp0 is this .bat's own folder, so the
rem runner works from ANY drive/user copy instead of only C:\Users\User.
rem If this copy has no .venv (only the live C: tree does), fall back to the
rem live project so BOTH runners share ONE infinity_memory -- a second copy
rem with its own memory would silently diverge from the model's grounding.
set "HERE=%~dp0"
if not exist "%HERE%.venv\Scripts\python.exe" (
    echo This copy has no .venv - falling back to the live project.
    set "HERE=C:\Users\User\airflow_migration_project\"
)
cd /d "%HERE%"
echo Activating Environment...
call .venv\Scripts\activate
echo Starting Local Control Panel at http://127.0.0.1:8000 (project: %CD%)
python auto_runner_server.py
pause
