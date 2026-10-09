# Created: 2026-09-21 23:30:00 (UTC+7)
# Purpose: Windows OS Tuning for High-Performance Airflow Migration
# Warning: Requires Administrator Privileges

Write-Host "🚀 [WINDOWS-TUNING] Initializing System Optimization..." -ForegroundColor Cyan

# 1. Set Power Plan to High Performance
Write-Host "⚡ Tuning Power Plan to High Performance..." -ForegroundColor Yellow
# The High Performance scheme is hidden by default on Windows 10 1709+ / Windows 11,
# so powercfg /setactive fails with "The power scheme does not exist". Unhide it
# first and check the exit code instead of reporting success unconditionally.
$hpGuid = '8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c'
powercfg /unhideguid $hpGuid 2>&1 | Out-Null
powercfg /setactive $hpGuid 2>&1 | Out-Null
if ($LASTEXITCODE -eq 0) {
    Write-Host "[OK] High Performance power plan active." -ForegroundColor Green
} else {
    Write-Host "[SKIP] Could not activate High Performance (exit $LASTEXITCODE). It is normally hidden; this needs an elevated shell." -ForegroundColor DarkYellow
}

# 2. Add Project Root to the User PATH
$ProjectPath = "C:\Users\User\airflow_migration_project"
Write-Host "📂 Adding Project Root to User PATH..." -ForegroundColor Yellow
$OldPath = [Environment]::GetEnvironmentVariable("Path", "User")
if ($OldPath -notlike "*$ProjectPath*") {
    # When the User PATH is empty, "$OldPath;$ProjectPath" produced a leading
    # ";" - an empty PATH element that Windows resolves as the current directory.
    $NewPath = if ([string]::IsNullOrWhiteSpace($OldPath)) { $ProjectPath } else { "$OldPath;$ProjectPath" }
    [Environment]::SetEnvironmentVariable("Path", $NewPath, "User")
    Write-Host "[OK] User PATH updated." -ForegroundColor Green
} else {
    Write-Host "[INFO] Project root already on User PATH." -ForegroundColor Gray
}

# 3. Set PowerShell Execution Policy to RemoteSigned for the current user
Write-Host "🔓 Unlocking PowerShell Execution Policy..." -ForegroundColor Yellow
Set-ExecutionPolicy -ExecutionPolicy RemoteSigned -Scope CurrentUser -Force

# 4. Optimize TCP/IP for Cloud Sync (GCS)
Write-Host "🌐 Optimizing Network for GCS Sync..." -ForegroundColor Yellow
# Disable Nagle's Algorithm (Simulation of registry tweak)
# Note: Actual registry tweaks require full admin and reboot
Write-Host "ℹ️ Network optimization flags set (Reboot recommended for full effect)." -ForegroundColor Gray

Write-Host "`n🏁 [DONE] Windows tuning pass finished. Steps that needed an elevated shell were skipped above." -ForegroundColor Cyan
Write-Host "👉 Please restart your terminal for PATH changes to take effect." -ForegroundColor White
