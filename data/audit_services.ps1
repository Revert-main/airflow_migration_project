$ErrorActionPreference = 'SilentlyContinue'
Write-Host '--- node server.cjs processes ---'
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'server\.cjs' } | ForEach-Object {
  Write-Host ('PID=' + $_.ProcessId)
}
Write-Host '--- port 80 ---'
$c = New-Object Net.Sockets.TcpClient
try { $c.Connect('127.0.0.1', 80); $c.Close(); Write-Host 'port80=OPEN' } catch { Write-Host 'port80=CLOSED' }
Write-Host '--- ftp ports 2121-2124 ---'
foreach ($p in 2121,2122,2123,2124) {
  $t = New-Object Net.Sockets.TcpClient
  try { $t.Connect('127.0.0.1', $p); $t.Close(); Write-Host ('port' + $p + '=OPEN') } catch { Write-Host ('port' + $p + '=CLOSED') }
}
Write-Host '--- status endpoint ---'
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1/api/whoisthis/status' -UseBasicParsing -TimeoutSec 5
  Write-Host ('status=' + $r.StatusCode)
} catch {
  Write-Host ('statusERR=' + $_.Exception.Message)
}
Write-Host '--- token endpoints ---'
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1/token/list' -UseBasicParsing -TimeoutSec 5
  Write-Host ('tokenlist=' + $r.StatusCode)
} catch {
  Write-Host ('tokenlistERR=' + $_.Exception.Message)
}

# time: real 2026-12-16T04:04:04.488Z  |  warped 2026-12-16T04:04:25.800Z (+00:00:13.096)  |  5.0x  |  saved 13.096s  |  real 00:00:06.548  |  modelled 00:00:19.644  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
