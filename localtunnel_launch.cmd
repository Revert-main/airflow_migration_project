@echo off
REM 2026-12-04: launched from the global npm install instead of the npx cache.
REM The old npx-cache path (AppData\Local\npm-cache\_npx\...) gets wiped by
REM "npm cache clean" and left the keeper looping on MODULE_NOT_FOUND for hours.
"C:\Program Files\nodejs\node.exe" "C:\Users\Administrator\AppData\Roaming\npm\node_modules\localtunnel\bin\lt.js" --port 80 --subdomain wtassistant2 > "C:\Users\User\airflow_migration_project\logs\localtunnel_current.log" 2>&1

