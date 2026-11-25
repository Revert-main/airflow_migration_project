$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*VSCODE0_LOCALHOST_UI*server.js*' })
foreach ($p in $old) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
Stop-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
Start-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI' -ErrorAction SilentlyContinue
for ($i = 0; $i -lt 8; $i++) {
  $l = @(Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue)
  if ($l.Count -gt 0) {
    try {
      $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8097/api/status' -UseBasicParsing -TimeoutSec 8
      "HTTP=" + $r.StatusCode + " body=" + $r.Content.Substring(0, [Math]::Min(220, $r.Content.Length))
      break
    } catch { "listener pid=" + $l[0].OwningProcess + " but http failed: " + $_.Exception.Message }
  }
  Start-Sleep -Seconds 5
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')

# time: real 2026-11-25T08:34:06.257Z  |  warped 2026-11-25T08:34:51.555Z (+00:00:04.016)  |  5.0x  |  saved 4.016s  |  real 00:00:02.009  |  modelled 00:00:06.025  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
