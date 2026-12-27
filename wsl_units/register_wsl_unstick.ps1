# Register the wsl-unstick watchdog (idempotent). Run once; needs no elevation:
# it only kills this user's own wsl.exe processes.
#   pwsh -File C:\Users\User\airflow_migration_project\wsl_units\register_wsl_unstick.ps1
#
# schtasks, not Register-ScheduledTask: the repetition we want (every 5 min,
# forever) is easy to express as /sc minute /mo 5, while the PowerShell route
# fights the task XML schema twice over - -RepetitionDuration MaxValue is
# rejected ("Duration:P99999999DT23H59M59S incorrectly formatted") and a
# ClientOnly MSFT_TaskDailyTrigger does not bind to Register-ScheduledTask's
# -Trigger parameter (PSTypeName mismatch).

$ErrorActionPreference = 'Stop'
$name = 'wsl-unstick'
$script = 'C:\Users\User\airflow_migration_project\wsl_units\wsl_unstick.ps1'
$pwsh = 'C:\Program Files\PowerShell\7\pwsh.exe'

# Re-registering must remove the old trigger set first, else /f still keeps it.
& schtasks.exe /delete /tn $name /f 2>&1 | Out-Null

$tr = '"{0}" -NoProfile -WindowStyle Hidden -ExecutionPolicy Bypass -File "{1}"' -f $pwsh, $script
& schtasks.exe /create /tn $name /tr $tr /sc minute /mo 5 /f
if ($LASTEXITCODE -ne 0) { throw "schtasks /create failed rc=$LASTEXITCODE" }

$task = Get-ScheduledTask -TaskName $name
$info = Get-ScheduledTaskInfo -TaskName $name
[pscustomobject]@{
    TaskName    = $task.TaskName
    State       = $task.State
    NextRunTime = $info.NextRunTime
} | Format-List | Out-String | Write-Output
