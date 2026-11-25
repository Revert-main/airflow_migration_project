# ============================================================================
#  install_autostart.ps1 - make the box come back by itself.
#
#  Two tasks, because they answer different questions:
#
#    SaraInfinity-StartAll    at boot, once.  "Is everything up after a reboot?"
#    SaraInfinity-Watchdog    every 60s,       "Is everything still up?"
#
#  Both are deliberately the thin scripts already in the project rather than a copy of
#  the logic. A scheduled task that carries its own copy of the service list is a second
#  list, and the day a port changes one of them is wrong and the other is not.
#
#  -Once is what the watchdog task runs at startup: it checks, starts anything down, and
#  exits. The watchdog role belongs to the boot task, which starts at boot, so there is
#  no window where the box is up and unwatched.
#
#  Run once to install, and again after changing anything it calls:
#     .\install_autostart.ps1
#     .\install_autostart.ps1 -Remove
# ============================================================================

[CmdletBinding()]
param([switch]$Remove)

$ErrorActionPreference = 'Continue'
$Project = 'F:\Users\User\airflow_migration_project'
$StartScript = Join-Path $Project 'start_all.ps1'
$WatchScript = Join-Path $Project 'watch_services.ps1'

$StartTask = 'SaraInfinity-StartAll'
$WatchTask = 'SaraInfinity-Watchdog'

if ($Remove) {
    foreach ($n in @($StartTask, $WatchTask)) {
        $t = Get-ScheduledTask $n -ErrorAction SilentlyContinue
        if ($t) { Unregister-ScheduledTask $n -Confirm:$false; "  removed $n" }
    }
    Write-Host 'done.' -ForegroundColor Green
    exit 0
}

foreach ($s in @($StartScript, $WatchScript)) {
    if (-not (Test-Path $s)) { Write-Host "missing $s -- refusing to register tasks that cannot run" -ForegroundColor Red; exit 1 }
}

# ---------------------------------------------------------------------------
Write-Host '=== registering ===' -ForegroundColor Cyan

# 1. bring everything up at boot
$bootAction = New-ScheduledTaskAction -Execute 'powershell.exe' `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$StartScript`" -Quiet" `
    -WorkingDirectory $Project
$bootTrigger = New-ScheduledTaskTrigger -AtStartup
# Boot, not logon: WSL and Airflow come up on their own under systemd, and the portal
# wants them there. Delaying to logon would mean the box is unreachable over the LAN for
# as long as nobody sits down at it.
$bootSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 1) `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Minutes 10)
Register-ScheduledTask -TaskName $StartTask -Action $bootAction -Trigger $bootTrigger `
    -Settings $bootSettings -Description 'Sara Infinity: start chocolate, whatisthis, mode-chat, infinity api and check WSL/Airflow' `
    -Force | Out-Null
Write-Host "  $StartTask  -> at startup, start_all.ps1 -Quiet" -ForegroundColor Green

# 2. keep them up
$watchAction = New-ScheduledTaskAction -Execute 'C:\Program Files\PowerShell\7\pwsh.exe' `
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$WatchScript`" -Once" `
    -WorkingDirectory $Project
# One pass per trigger, not one perpetual loop: an infinite watcher stays in
# Task Scheduler as Running forever, so every later trigger is refused and there is
# no clean way to tell a healthy watcher from a stuck one. A one-minute one-shot
# checks, repairs, reaps, exits, and leaves a successful Last Result behind it.
$watchTrigger = New-ScheduledTaskTrigger -Once -At (Get-Date).AddMinutes(1) `
    -RepetitionInterval (New-TimeSpan -Minutes 1) -RepetitionDuration (New-TimeSpan -Days 3650)
$watchSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2) `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
Register-ScheduledTask -TaskName $WatchTask -Action $watchAction -Trigger $watchTrigger `
    -Settings $watchSettings -Description 'Sara Infinity: watchdog, restarts any service that stops answering' `
    -Force | Out-Null
Write-Host "  $WatchTask  -> every minute, watch_services.ps1" -ForegroundColor Green

# ---------------------------------------------------------------------------
Write-Host ''
Write-Host '=== verifying ===' -ForegroundColor Cyan
foreach ($n in @($StartTask, $WatchTask)) {
    $t = Get-ScheduledTask $n -ErrorAction SilentlyContinue
    if (-not $t) { Write-Host "  $n  NOT REGISTERED" -ForegroundColor Red; continue }
    $a = ($t.Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments }) -join ''
    Write-Host ("  {0,-24} state={1,-9} enabled={2}" -f $n, $t.State, $t.Settings.Enabled) -ForegroundColor Gray
    Write-Host ("      {0}" -f $a.Substring(0, [Math]::Min(120, $a.Length))) -ForegroundColor DarkGray
}

Write-Host ''
Write-Host 'test them now:' -ForegroundColor Cyan
Write-Host "  Start-ScheduledTask $StartTask" -ForegroundColor DarkGray
Write-Host "  Start-ScheduledTask $WatchTask   # runs in the background; Stop-ScheduledTask to stop" -ForegroundColor DarkGray
Write-Host "  Get-Content .\logs\watch_services.log -Tail 20" -ForegroundColor DarkGray
