$bat = 'F:\Users\User\airflow_migration_project\data\run_whatisthis.cmd'
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument ('/c "' + $bat + '"')
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -ErrorAction Stop
"action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })
$stuck = @(Get-CimInstance Win32_Process -Filter "Name='cmd.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' })
foreach ($p in $stuck) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' })
foreach ($p in $old) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 10; $i++) {
  $l = @(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)
  if ($l.Count -gt 0) { "LISTENING pid=" + $l[0].OwningProcess; break }
  Start-Sleep -Seconds 5
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"procs: " + ((@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' }) | ForEach-Object { $_.ProcessId }) -join ',')
"--- log tail ---"
Get-Content 'C:\ProgramData\whatisthis\logs\standalone-task.log' -Tail 8 -ErrorAction SilentlyContinue

# time: real 2026-12-16T04:04:05.916Z  |  warped 2026-12-16T04:04:30.085Z (+00:00:15.953)  |  5.0x  |  saved 15.953s  |  real 00:00:07.976  |  modelled 00:00:23.929  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
