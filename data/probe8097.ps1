$ErrorActionPreference = 'SilentlyContinue'
"--- raw TCP probe :8097 ---"
$c = New-Object Net.Sockets.TcpClient
try {
  $c.Connect('127.0.0.1', 8097)
  $s = $c.GetStream()
  $s.ReadTimeout = 4000
  $nl = [char]13 + [char]10
  $req = 'GET / HTTP/1.0' + $nl + 'Host: 127.0.0.1' + $nl + $nl
  $b = [Text.Encoding]::ASCII.GetBytes($req)
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $s.Write($b, 0, $b.Length)
  $buf = New-Object byte[] 500
  try {
    $n = $s.Read($buf, 0, 500)
    $sw.Stop()
    $head = ''
    if ($n -gt 0) { $head = ([Text.Encoding]::ASCII.GetString($buf, 0, $n) -split $nl)[0] }
    "probe: $n bytes in $($sw.ElapsedMilliseconds)ms :: $head"
  } catch {
    $sw.Stop()
    "probe: NO_REPLY in $($sw.ElapsedMilliseconds)ms :: $($_.Exception.Message)"
  }
} catch { "probe: CONNECT_FAIL $($_.Exception.Message)" }
finally { $c.Close() }

"--- screensys processes ---"
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match 'screensys' } |
  ForEach-Object { "pid=$($_.ProcessId) cmd=$($_.CommandLine)" }

"--- what listens on common ports (screensys candidates) ---"
foreach ($port in @(8095, 8096, 8097, 8098, 9097)) {
  $l = Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
  if ($l) {
    $pr = Get-Process -Id $l.OwningProcess -ErrorAction SilentlyContinue
    "port $port -> pid $($l.OwningProcess) $($pr.ProcessName)"
  } else { "port $port -> none" }
}

"--- K:\VSCODE0 file ---"
Get-Item 'K:\VSCODE0_LOCALHOST_UI\server.js' | Select-Object Length, LastWriteTime | Format-List | Out-String

# time: real 2026-12-16T04:04:06.044Z  |  warped 2026-12-16T04:04:30.467Z (+00:00:16.207)  |  5.0x  |  saved 16.207s  |  real 00:00:08.104  |  modelled 00:00:24.312  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
