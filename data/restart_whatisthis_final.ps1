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

# time: real 2026-12-11T07:27:44.877Z  |  warped 2026-12-11T07:27:46.329Z (+00:00:00.821)  |  5.0x  |  saved 0.821s  |  real 00:00:00.410  |  modelled 00:00:01.231  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
