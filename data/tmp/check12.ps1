# check12.ps1 - ตรวจ ngrok / LAN IP / ว่าคุณเข้าจากทางไหนได้บ้าง
$ErrorActionPreference = 'SilentlyContinue'

"== A. ngrok tunnel (:4040/api/tunnels) =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1:4040/api/tunnels" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
  $j = $r.Content | ConvertFrom-Json
  "  HTTP $($r.StatusCode) tunnels=$($j.tunnels.Count)"
  foreach ($t in $j.tunnels) { "    $($t.public_url) -> $($t.config.addr)" }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(100, $_.Exception.Message.Length)) }

"== B. ngrok_url.json =="
$f = 'C:\Users\User\airflow_migration_project\infinity_memory\ngrok_url.json'
if (Test-Path $f) { Get-Content $f -Raw | ForEach-Object { "  " + $_.TrimEnd() } }

"== C. public URL reachable? =="
$j = Get-Content $f -Raw -ErrorAction SilentlyContinue | ConvertFrom-Json
if ($j -and $j.url) {
  try { $r = Invoke-WebRequest $j.url -UseBasicParsing -TimeoutSec 10 -MaximumRedirection 3 -ErrorAction Stop; "  HTTP $($r.StatusCode)" }
  catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(100, $_.Exception.Message.Length)) }
}

"== D. LAN IP ของเครื่องนี้ (เข้า /vmmint จากเครื่องอื่นใน LAN) =="
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^(127\.|169\.254\.)' } | ForEach-Object {
  "  $($_.IPAddress) on $($_.InterfaceAlias)"
}

"== E. :80 bound to all interfaces? =="
Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | ForEach-Object { "  local=$($_.LocalAddress):$($_.LocalPort) PID=$($_.OwningProcess)" }

"== F. vmmint page via LAN IP =="
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -match '^192\.168\.' } | Select-Object -First 2 | ForEach-Object {
  $ip = $_.IPAddress
  try { $r = Invoke-WebRequest "http://$ip/vmmint" -UseBasicParsing -TimeoutSec 6 -ErrorAction Stop; "  http://$ip/vmmint -> HTTP $($r.StatusCode)" }
  catch { "  http://$ip/vmmint FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(80, $_.Exception.Message.Length)) }
}

# time: real 2026-12-26T13:03:20.416Z  |  warped 2026-12-26T13:03:21.532Z (+00:00:00.937)  |  5.0x  |  saved 0.937s  |  real 00:00:00.468  |  modelled 00:00:01.405  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
