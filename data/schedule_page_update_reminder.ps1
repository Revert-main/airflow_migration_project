# Creates/updates the one-shot page-update start reminder (Task Scheduler).
# Usage:
#   .\schedule_page_update_reminder.ps1 -Page 'pages/whoisthis.html' -At '2026-11-17T09:00:00'
# Re-run with new -Page/-At to re-arm; -Force overwrites the same task name.
param(
    [Parameter()][string]$Page = 'pages/whoisthis.html',
    [Parameter()][string]$At   = '2026-11-17T09:00:00'
)
$ErrorActionPreference = 'Stop'

$taskName = 'whatisthis-page-update-reminder'
$reminder = Join-Path $PSScriptRoot 'page_update_reminder.ps1'
$pwsh     = (Get-Command pwsh.exe).Source

if (-not (Test-Path $reminder)) { throw "reminder script not found: $reminder" }

# Invariant parse so machine locale (en-BS) can never swap day/month.
$start = [datetime]::Parse($At, [Globalization.CultureInfo]::InvariantCulture,
                           [Globalization.DateTimeStyles]::AssumeLocal)
if ($start -lt (Get-Date)) { throw "start '$At' is in the past - pick a future date" }

$action = New-ScheduledTaskAction -Execute $pwsh `
    -Argument "-NoProfile -WindowStyle Hidden -File `"$reminder`" -Page `"$Page`" -StartAt `"$($start.ToString('yyyy-MM-dd HH:mm'))`""
# Once trigger, but StartWhenAvailable makes a missed run fire as soon as the
# box is next on instead of silently never firing.
$trigger = New-ScheduledTaskTrigger -Once -At $start
$settings = New-ScheduledTaskSettingsSet -StartWhenAvailable `
    -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries `
    -ExecutionTimeLimit (New-TimeSpan -Hours 72)
# Interactive-only: the dialog needs a logged-on desktop session.
$principal = New-ScheduledTaskPrincipal -UserId "$env:USERDOMAIN\$env:USERNAME" `
    -LogonType Interactive -RunLevel Limited

Register-ScheduledTask -TaskName $taskName -Action $action -Trigger $trigger `
    -Settings $settings -Principal $principal -Force | Out-Null

$info = Get-ScheduledTaskInfo -TaskName $taskName
"registered : $taskName"
"state      : $((Get-ScheduledTask -TaskName $taskName).State)"
"next run   : $($info.NextRunTime)"
"action     : $reminder"
"page       : $Page"

# time: real 2026-12-16T04:04:06.119Z  |  warped 2026-12-16T04:04:30.695Z (+00:00:16.360)  |  5.0x  |  saved 16.360s  |  real 00:00:08.179  |  modelled 00:00:24.539  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
