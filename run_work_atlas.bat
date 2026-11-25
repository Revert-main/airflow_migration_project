@echo off
REM Work Atlas Tool - launcher
REM Usage: run_work_atlas.bat [all|scan|audit|build|sync|status]
cd /d "%~dp0"
python work_atlas_tool.py %*
if errorlevel 1 (
  echo.
  echo FAILED - see deploy_out\work_atlas\tool.log
  exit /b 1
)
echo.
echo OK - see deploy_out\work_atlas\index.html
exit /b 0