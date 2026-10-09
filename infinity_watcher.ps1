# Created: 2026-09-21 22:16:00 (UTC+7)
# Purpose: Wait for gcp_root_key.json to appear, then run the root process once.

$ErrorActionPreference = 'Stop'

$PROJECT_ROOT = Split-Path -Parent $MyInvocation.MyCommand.Path
$KEY_PATH = Join-Path $PROJECT_ROOT 'gcp_root_key.json'
$KEY_BACKUP = Join-Path $PROJECT_ROOT 'gcp_root_key.json.bak'
$SCRIPT = Join-Path $PROJECT_ROOT 'gcp_root_all.py'
$PYTHON = Join-Path $PROJECT_ROOT '.venv\Scripts\python.exe'
$POLL_SECONDS = 10
# The previous version had no deadline at all: a 10-second poll that ran
# forever if the key never appeared.
$DEADLINE_MINUTES = 120

if (-not (Test-Path -LiteralPath $SCRIPT)) { throw "missing: $SCRIPT" }
if (-not (Test-Path -LiteralPath $PYTHON)) { throw "missing: $PYTHON" }

$deadline = (Get-Date).AddMinutes($DEADLINE_MINUTES)
Write-Host "infinity_watcher: waiting for $KEY_PATH (max $DEADLINE_MINUTES min)" -ForegroundColor Cyan

while ((Get-Date) -lt $deadline) {
    if (Test-Path -LiteralPath $KEY_PATH) {
        Write-Host "Key detected! Starting Root Process..." -ForegroundColor Green

        & $PYTHON $SCRIPT
        $code = $LASTEXITCODE

        # gcp_root_all.py returns 0 on ADC failure and swallows BQ/GCS errors,
        # so the old script printed "Root Process Completed" and backed the key
        # up even when nothing had been downloaded - the work was never retried.
        if ($code -ne 0) {
            Write-Host "Root Process FAILED exit=$code - key left in place for retry" -ForegroundColor Red
            exit $code
        }

        Move-Item -LiteralPath $KEY_PATH -Destination $KEY_BACKUP -Force
        Write-Host "Root Process Completed. Key backed up." -ForegroundColor Cyan
        exit 0
    }
    Start-Sleep -Seconds $POLL_SECONDS
}

Write-Host "infinity_watcher: timed out after $DEADLINE_MINUTES min waiting for $KEY_PATH" -ForegroundColor Red
exit 1
