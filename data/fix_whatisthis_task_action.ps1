$node = 'F:\Program Files\whatisthis\app\node.exe'
$src = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$action = New-ScheduledTaskAction -Execute $node -Argument ('"' + $src + '"')
Set-ScheduledTask -TaskName 'whatisthis' -Action $action -ErrorAction Stop
"action: " + ((Get-ScheduledTask -TaskName 'whatisthis').Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments })
taskkill /pid 22168 /F 2>&1 | Out-String
$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' })
foreach ($p in $old) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
Stop-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
Start-ScheduledTask -TaskName 'whatisthis' -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 8; $i++) {
  $l = @(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)
  if ($l.Count -gt 0) { "LISTENING pid=" + $l[0].OwningProcess; break }
  Start-Sleep -Seconds 5
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"procs: " + ((@(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' }) | ForEach-Object { $_.ProcessId }) -join ',')

# time: real 2026-11-25T08:34:05.464Z  |  warped 2026-11-25T08:34:49.178Z (+00:00:02.432)  |  5.0x  |  saved 2.432s  |  real 00:00:01.216  |  modelled 00:00:03.648  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
