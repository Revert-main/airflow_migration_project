$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""F:\Program Files\whatisthis\app\node.exe" "F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1"'
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
'task action now: ' + (Get-ScheduledTask -TaskName 'whatisthis').Actions.ToString()
'state: ' + (Get-ScheduledTask -TaskName 'whatisthis').State

# time: real 2026-11-25T08:34:06.328Z  |  warped 2026-11-25T08:34:51.768Z (+00:00:04.158)  |  5.0x  |  saved 4.158s  |  real 00:00:02.080  |  modelled 00:00:06.238  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
