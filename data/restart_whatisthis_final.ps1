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
"task state: " + (Get-ScheduledTask -TaskName 'whatisthis').State

# time: real 2026-12-16T04:04:06.102Z  |  warped 2026-12-16T04:04:30.642Z (+00:00:16.324)  |  5.0x  |  saved 16.324s  |  real 00:00:08.162  |  modelled 00:00:24.486  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
