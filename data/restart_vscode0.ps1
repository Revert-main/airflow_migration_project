$root = 'J:\VSCODE0_LOCALHOST_UI'
$port = 8098   # the portal relay (server.cjs VSCODE0_UPSTREAM) points at 8098 since 2026-11-25.
               # It used to check 8097 here, which screensys took over the same day, so this
               # script waited on a port the program no longer owned and reported "no listener"
               # even when the program was up.

$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -like '*VSCODE0_LOCALHOST_UI*server.js*' })
foreach ($p in $old) { taskkill /pid $p.ProcessId /F 2>&1 | Out-String }
Stop-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI' -ErrorAction SilentlyContinue
Start-Sleep -Seconds 3
Start-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI' -ErrorAction SilentlyContinue

for ($i = 0; $i -lt 8; $i++) {
  $l = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)
  if ($l.Count -gt 0) {
    try {
      $r = Invoke-WebRequest -Uri "http://127.0.0.1:$port/api/status" -UseBasicParsing -TimeoutSec 8
      "HTTP=" + $r.StatusCode + " body=" + $r.Content.Substring(0, [Math]::Min(220, $r.Content.Length))
      break
    } catch { "listener pid=" + $l[0].OwningProcess + " but http failed: " + $_.Exception.Message }
  }
  Start-Sleep -Seconds 5
}
"listeners: " + (((@(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')

# time: real 2026-12-11T07:27:44.876Z  |  warped 2026-12-11T07:27:46.325Z (+00:00:00.818)  |  5.0x  |  saved 0.818s  |  real 00:00:00.409  |  modelled 00:00:01.227  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
