$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument '/c ""F:\Program Files\whatisthis\app\node.exe" "F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs" >> "C:\ProgramData\whatisthis\logs\standalone-task.log" 2>&1"'
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -Force -ErrorAction SilentlyContinue
Start-Sleep -Seconds 5
'task action now: ' + (Get-ScheduledTask -TaskName 'whatisthis').Actions.ToString()
'state: ' + (Get-ScheduledTask -TaskName 'whatisthis').State

# time: real 2026-12-11T07:27:44.907Z  |  warped 2026-12-11T07:27:46.419Z (+00:00:00.881)  |  5.0x  |  saved 0.881s  |  real 00:00:00.440  |  modelled 00:00:01.321  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
