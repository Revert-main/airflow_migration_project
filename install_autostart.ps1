# ============================================================================
#  install_autostart.ps1 - make the box come back by itself.
#
#  Two tasks, because they answer different questions:
#
#    SaraInfinity-StartAll    at boot, once.  "Is everything up after a reboot?"
#    SaraInfinity-Watchdog    at logon, one long-lived loop with a 1-minute retry net.
#                             "Is everything still up?"
#
#  Both are deliberately the thin scripts already in the project rather than a copy of
#  the logic. A scheduled task that carries its own copy of the service list is a second
#  list, and the day a port changes one of them is wrong and the other is not.
#
#  The watcher is ONE persistent process. Measured 2026-11-26: a -Once task spawned
#  a fresh slow PowerShell every minute (39 s just to reach its first log line), and
#  stopping that task killed every service its start_all.ps1 child had spawned. The
#  logon trigger therefore has a 1-minute repetition only as a recovery net: with
#  MultipleInstances IgnoreNew it cannot start a second watcher while the loop is
#  alive. Measured 2026-11-28: the loop exited on 2026-11-27 and nothing retried until
#  the next logon, leaving :8192 down all day. The loop writes a 5-minute heartbeat.
#
#  Run once to install, and again after changing anything it calls:
#     .\install_autostart.ps1
#     .\install_autostart.ps1 -Remove
# ============================================================================

[CmdletBinding()]
param([switch]$Remove)

$ErrorActionPreference = 'Continue'
$Project = 'C:\Users\User\airflow_migration_project'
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
$bootAction = New-ScheduledTaskAction -Execute 'C:\Program Files\PowerShell\7\pwsh.exe' `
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
    -Argument "-NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File `"$WatchScript`" -IntervalSec 60 -Quiet" `
    -WorkingDirectory $Project
# One long-lived watcher, not a one-minute one-shot. A -Once repetition restarts
# PowerShell every minute and any Stop-ScheduledTask kills the whole service tree
# it spawned. The loop stays Running by design; its 5-minute heartbeat in
# watch_services.log is the health signal, not the Task Scheduler state.
$watchTrigger = New-ScheduledTaskTrigger -AtLogOn -User ([System.Security.Principal.WindowsIdentity]::GetCurrent().Name)
# Recovery net, not a second watcher: IgnoreNew below keeps the long-lived loop as
# the only instance. It must live in the task definition, or a reinstall silently
# removes the retry that brought :8192 back on 2026-11-28.
$watchTrigger.Repetition.Interval = (New-TimeSpan -Minutes 1)
$watchTrigger.Repetition.StopAtDurationEnd = $false
$watchSettings = New-ScheduledTaskSettingsSet -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -StartWhenAvailable -RestartCount 3 -RestartInterval (New-TimeSpan -Minutes 2) `
    -MultipleInstances IgnoreNew -ExecutionTimeLimit (New-TimeSpan -Seconds 0)
Register-ScheduledTask -TaskName $WatchTask -Action $watchAction -Trigger $watchTrigger `
    -Settings $watchSettings -Description 'Sara Infinity: watchdog, restarts any service that stops answering' `
    -Force | Out-Null
Write-Host "  $WatchTask  -> at logon, long-lived watch_services.ps1 -IntervalSec 60" -ForegroundColor Green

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

# A green registration is not enough: the retry net is the part that was missing.
$watchNow = Get-ScheduledTask $WatchTask -ErrorAction SilentlyContinue
$rep = ''
if ($watchNow -and $watchNow.Triggers.Count -gt 0) { $rep = [string]$watchNow.Triggers[0].Repetition.Interval }
if ($rep -eq 'PT1M') { Write-Host '  watchdog retry net PT1M confirmed' -ForegroundColor Green }
else { Write-Host "  watchdog retry net MISSING (interval='$rep') -- a stopped loop will not retry" -ForegroundColor Red }

Write-Host ''
Write-Host 'test them now:' -ForegroundColor Cyan
Write-Host "  Start-ScheduledTask $StartTask" -ForegroundColor DarkGray
Write-Host "  Start-ScheduledTask $WatchTask   # long-lived loop; Stop-ScheduledTask to stop" -ForegroundColor DarkGray
Write-Host "  Get-Content .\logs\watch_services.log -Tail 20" -ForegroundColor DarkGray
