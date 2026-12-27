@echo off
REM Keep the WhatisThis portal on one fixed public hostname.
REM localtunnel only grants --subdomain when that name is free at connect time;
REM right after a restart it can still be held and a random name is returned.
REM Detect that, drop the tunnel and retry until the fixed name comes back.
setlocal
set DIR=C:\Users\User\airflow_migration_project
set CUR=%DIR%\logs\localtunnel_current.log
set LOG=%DIR%\logs\localtunnel.log
set PS=C:\WINDOWS\system32\WindowsPowerShell\v1.0\powershell.exe
set URL=https://wtassistant2.loca.lt
set BAD=0

:loop
if exist "%CUR%" del "%CUR%" >nul 2>&1
start "" /b cmd /c "%DIR%\localtunnel_launch.cmd"

:waiturl
timeout /t 5 /nobreak >nul
findstr /C:"%URL%" "%CUR%" >nul 2>&1
if not errorlevel 1 goto good
findstr /C:"your url is:" "%CUR%" >nul 2>&1
if not errorlevel 1 goto wrong
goto waiturl

:wrong
echo [%date% %time%] random hostname, retrying >> "%LOG%"
type "%CUR%" >> "%LOG%"
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%DIR%\localtunnel_kill.ps1"
timeout /t 20 /nobreak >nul
goto loop

:good
echo [%date% %time%] up %URL% >> "%LOG%"
set BAD=0

:watch
REM Probe through the public hostname, not just the process. A half-open
REM tunnel leaves node.exe alive while the URL answers 502/408.
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%DIR%\localtunnel_control.ps1" -Mode healthy
if errorlevel 1 goto unhealthy
set BAD=0
timeout /t 15 /nobreak >nul
goto watch

:unhealthy
set /A BAD+=1
echo [%date% %time%] health probe failed (%BAD%) >> "%LOG%"
if %BAD% LSS 3 (
  timeout /t 15 /nobreak >nul
  goto watch
)
echo [%date% %time%] tunnel half-open, restarting >> "%LOG%"
"%PS%" -NoProfile -ExecutionPolicy Bypass -File "%DIR%\localtunnel_kill.ps1"
timeout /t 20 /nobreak >nul
goto loop

