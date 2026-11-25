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

# time: real 2026-11-25T08:34:04.815Z  |  warped 2026-11-25T08:34:47.231Z (+00:00:01.134)  |  5.0x  |  saved 1.134s  |  real 00:00:00.568  |  modelled 00:00:01.702  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
