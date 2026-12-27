$node = 'C:\Program Files\whatisthis\app\node.exe'
$src = 'C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$o = 'C:\ProgramData\whatisthis\logs\manual-out.log'
$e = 'C:\ProgramData\whatisthis\logs\manual-err.log'
$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*standalone.cjs*' })
foreach ($p in $old) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
Remove-Item $o, $e -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $node -ArgumentList @($src) -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
"manual pid=" + $p.Id
for ($i = 0; $i -lt 12; $i++) {
  $l = @(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)
  if ($l.Count -gt 0) { "LISTENING pid=" + $l[0].OwningProcess; break }
  Start-Sleep -Seconds 5
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"--- stderr ---"
Get-Content $e -ErrorAction SilentlyContinue | Select-Object -Last 8

# time: real 2026-12-26T13:03:20.393Z  |  warped 2026-12-26T13:03:21.462Z (+00:00:00.890)  |  5.0x  |  saved 0.890s  |  real 00:00:00.445  |  modelled 00:00:01.335  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
