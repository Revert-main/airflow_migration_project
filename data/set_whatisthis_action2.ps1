$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""F:\Program Files\whatisthis\app\node.exe" "F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1"'
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -ErrorAction SilentlyContinue
Start-Sleep -Seconds 6
"state: " + (Get-ScheduledTask -TaskName 'whatisthis').State
"actions: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments }) | Out-String

# time: real 2026-11-25T08:34:06.334Z  |  warped 2026-11-25T08:34:51.787Z (+00:00:04.171)  |  5.0x  |  saved 4.171s  |  real 00:00:02.086  |  modelled 00:00:06.257  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
