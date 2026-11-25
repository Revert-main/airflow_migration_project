# Created: 2026-09-21 23:50:00 (UTC+7)
# Purpose: Registers the post-restart sync script to Windows RunOnce registry.

# Without this, Set-ItemProperty failures are non-terminating and pass straight
# through, so the catch below was unreachable and the script reported success
# even when the key was never written.
$ErrorActionPreference = 'Stop'

$SyncScript = "F:\Users\User\airflow_migration_project\post_restart_sync.ps1"
$RunOncePath = "HKCU:\Software\Microsoft\Windows\CurrentVersion\RunOnce"

Write-Host "🔑 [REGISTRY] Registering One-Time Update Trigger..." -ForegroundColor Cyan

try {
    if (-not (Test-Path -LiteralPath $SyncScript)) {
        throw "target script does not exist: $SyncScript"
    }
    Set-ItemProperty -Path $RunOncePath -Name "AirflowMigrationSync" -Value "powershell.exe -ExecutionPolicy Bypass -File `"$SyncScript`""
    # Verify rather than assume - a RunOnce entry that silently failed to write
    # is invisible until you reboot.
    $written = (Get-ItemProperty -Path $RunOncePath -Name "AirflowMigrationSync" -ErrorAction Stop).AirflowMigrationSync
    Write-Host "[SUCCESS] RunOnce registered: $written" -ForegroundColor Green
} catch {
    Write-Host "[ERROR] Failed to register RunOnce key: $($_.Exception.Message)" -ForegroundColor Red
    exit 1
}
exit 0
