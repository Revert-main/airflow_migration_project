@echo off
rem Use the system node. The bundled app node (v26.10.0) intermittently starts,
rem prints its token warning, then stalls before binding :8788 with no further
rem CPU use (measured 2026-11-26, pid 19684 idle at 7 MB for over 3 minutes).
rem The same standalone.cjs under the system node (v26.13.1) bound :8788 and
rem answered /api/botphotal/health within 25 seconds.
rem
rem Bind every interface, not a literal LAN address. root.cjs:67 resolves WT_HOST
rem from the environment and the settings file deliberately cannot set it. With
rem 0.0.0.0 the service keeps working when DHCP moves the host from 192.168.1.10
rem to 192.168.1.71. Non-loopback callers are still gated by the private-address
rem check and lan.token in standalone.cjs:611-644.
set "WT_HOST=0.0.0.0"
"C:\Program Files\nodejs\node.exe" "C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1
