$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""F:\Program Files\whatisthis\app\node.exe" "F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1"'
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -ErrorAction SilentlyContinue
Start-Sleep -Seconds 6
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"actions: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments }) | Out-String

# time: real 2026-12-16T04:04:06.140Z  |  warped 2026-12-16T04:04:30.757Z (+00:00:16.401)  |  5.0x  |  saved 16.401s  |  real 00:00:08.200  |  modelled 00:00:24.601  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
