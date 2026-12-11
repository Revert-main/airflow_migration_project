$urls = @(
  "http://localhost/whoisthis",
  "http://localhost/vscode",
  "http://localhost/ide",
  "http://localhost/",
  "http://localhost/control"
)
foreach ($u in $urls) {
  try {
    $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 15 -MaximumRedirection 5
    "OK   $u -> $($r.StatusCode) len=$($r.Content.Length)"
  } catch {
    "ERR  $u -> $($_.Exception.Message)"
  }
}
"--- port 80 listener ---"
Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 3 LocalAddress,LocalPort,OwningProcess | Format-Table -AutoSize | Out-String
"--- node/python processes ---"
Get-Process node,python,pythonw -ErrorAction SilentlyContinue | Select-Object Id,ProcessName,CPU,StartTime | Format-Table -AutoSize | Out-String
"DONE"

# time: real 2026-12-11T07:27:44.957Z  |  warped 2026-12-11T07:27:46.568Z (+00:00:00.980)  |  5.0x  |  saved 0.980s  |  real 00:00:00.490  |  modelled 00:00:01.470  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
