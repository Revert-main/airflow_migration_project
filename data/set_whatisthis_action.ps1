$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""F:\Program Files\whatisthis\app\node.exe" "C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1"'
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
'task action now: ' + (Get-ScheduledTask -TaskName 'whatisthis').Actions.ToString()
'state: ' + (Get-ScheduledTask -TaskName 'whatisthis').State

# time: real 2026-12-26T13:03:20.386Z  |  warped 2026-12-26T13:03:21.442Z (+00:00:00.877)  |  5.0x  |  saved 0.877s  |  real 00:00:00.438  |  modelled 00:00:01.315  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
