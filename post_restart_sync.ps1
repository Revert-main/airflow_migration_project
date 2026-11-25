# Created: 2026-09-21 23:45:00 (UTC+7)
# Purpose: One-time post-restart synchronization and update.
# This script will be called by the Registry RunOnce key.

$ErrorActionPreference = "Stop"

$PROJECT_ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$LOG_FILE = Join-Path $PROJECT_ROOT "logs\post_restart_update.log"
$LOG_DIR = Split-Path -Parent $LOG_FILE
$VENV_PYTHON = Join-Path $PROJECT_ROOT ".venv\Scripts\python.exe"

if (-not (Test-Path -LiteralPath $LOG_DIR)) {
    New-Item -ItemType Directory -Path $LOG_DIR -Force | Out-Null
}

function Write-Log($msg) {
    $line = "$(Get-Date -Format 'yyyy-MM-dd HH:mm:ss') $msg"
    Write-Output $line
    Add-Content -LiteralPath $LOG_FILE -Value $line -Encoding UTF8
}

# Capture native stdout/stderr and append it ourselves. ">>" / "*>>" redirection
# of a native command writes UTF-16LE, which produced an unreadable log where
# every character was spaced out.
function Invoke-Step($name, $exe, $argList) {
    Write-Log "--- $name ---"
    $output = & $exe @argList 2>&1 | Out-String
    $code = $LASTEXITCODE
    if ($output) { Add-Content -LiteralPath $LOG_FILE -Value $output.TrimEnd() -Encoding UTF8 }
    if ($code -ne 0) { throw "$name exited $code" }
}

Write-Log "🚀 [POST-RESTART] Starting One-Time System Synchronization..."

# DBManager and LogManager resolve "migration_state.db" and "migration_logs\"
# relative to the process CWD. Without this the script either crashed or created a
# stray database outside the project.
Set-Location -LiteralPath $PROJECT_ROOT

# Bare `python` resolves to F:\Python314\python.exe on this machine, not the
# project venv that every other script uses.
$PY = if (Test-Path -LiteralPath $VENV_PYTHON) { $VENV_PYTHON } else { "python" }

# Resolve this host's own PowerShell binary instead of the bare name
# "powershell". Airflow's systemd units run tasks with an explicit PATH that
# does not include C:\Windows\System32\WindowsPowerShell\v1.0, so a bare name
# fails there even though it works from an interactive shell.
$PS_EXE = Join-Path $PSHOME $(if ($PSVersionTable.PSEdition -eq 'Core') { 'pwsh.exe' } else { 'powershell.exe' })
if (-not (Test-Path -LiteralPath $PS_EXE)) {
    throw "cannot locate a PowerShell executable under $PSHOME"
}

$failed = $false

try {
    Invoke-Step "Root Map sync" $PS_EXE @(
        "-NoProfile", "-ExecutionPolicy", "Bypass", "-File",
        (Join-Path $PROJECT_ROOT "auto_evolve.ps1")
    )

    Invoke-Step "System Pulse Check" $PY @((Join-Path $PROJECT_ROOT "nexus_core.py"))

    Invoke-Step "DAG scan" $PY @(
        (Join-Path $PROJECT_ROOT "airflow_migration_scanner.py"),
        (Join-Path $PROJECT_ROOT "dags")
    )

    # Only reachable when every step above returned 0. A native command's
    # non-zero exit code never raises in PowerShell, so the previous version
    # printed "SUCCESS" even when step 2 died on a JSONDecodeError.
    Write-Log "✅ [SUCCESS] Post-restart update completed. steps=3 failed=0"
} catch {
    $failed = $true
    Write-Log "❌ [ERROR] Post-restart update failed: $($_.Exception.Message)"
}

Write-Log "🏁 Process finished."
exit $(if ($failed) { 1 } else { 0 })
