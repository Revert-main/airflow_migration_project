@echo off
setlocal
cd /d "%~dp0"
start "note.js" /min node note.js
endlocal
