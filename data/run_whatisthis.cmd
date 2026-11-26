@echo off
rem Use the system node. The bundled app node (v26.10.0) intermittently starts,
rem prints its token warning, then stalls before binding :8788 with no further
rem CPU use (measured 2026-11-26, pid 19684 idle at 7 MB for over 3 minutes).
rem The same standalone.cjs under the system node (v26.13.1) bound :8788 and
rem answered /api/botphotal/health within 25 seconds.
"C:\Program Files\nodejs\node.exe" "F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1
