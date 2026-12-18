$ErrorActionPreference = 'SilentlyContinue'
$base = 'http://127.0.0.1'
function Try-Get($path) {
  try {
    $r = Invoke-WebRequest -Uri ($base + $path) -UseBasicParsing -TimeoutSec 8
    return [pscustomobject]@{ path = $path; status = $r.StatusCode; len = $r.RawContentLength; body = $r.Content.Substring(0, [Math]::Min(220, $r.Content.Length)) }
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    return [pscustomobject]@{ path = $path; status = $code; len = 0; body = $_.Exception.Message }
  }
}
function Try-Post($path, $json) {
  try {
    $r = Invoke-WebRequest -Uri ($base + $path) -Method Post -ContentType 'application/json' -Body $json -UseBasicParsing -TimeoutSec 20
    return [pscustomobject]@{ path = $path; status = $r.StatusCode; len = $r.RawContentLength; body = $r.Content.Substring(0, [Math]::Min(400, $r.Content.Length)) }
  } catch {
    $code = 0
    $b = ''
    if ($_.Exception.Response) {
      $code = [int]$_.Exception.Response.StatusCode
      try { $stream = $_.Exception.Response.GetResponseStream(); $reader = New-Object System.IO.StreamReader($stream); $b = $reader.ReadToEnd() } catch {}
    }
    return [pscustomobject]@{ path = $path; status = $code; len = 0; body = ($b + ' ' + $_.Exception.Message) }
  }
}
function Try-Delete($path) {
  try {
    $r = Invoke-WebRequest -Uri ($base + $path) -Method Delete -UseBasicParsing -TimeoutSec 8
    return [pscustomobject]@{ path = $path; status = $r.StatusCode; len = $r.RawContentLength; body = $r.Content }
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    return [pscustomobject]@{ path = $path; status = $code; len = 0; body = $_.Exception.Message }
  }
}
$out = @()
$out += Try-Get '/whoisthis'
$out += Try-Get '/api/whoisthis/status'
$out += Try-Get '/api/whoisthis/chat/history?limit=5'
$out += Try-Get '/api/whoisthis/search?q=lofi&type=youtube&limit=3'
$out += Try-Post '/api/whoisthis/chat' '{"message":"สวัสดี"}'
$out += Try-Post '/api/whoisthis/chat' '{"message":"ค้น ประวัติกรุงเทพ wiki"}'
$out += Try-Post '/api/whoisthis/chat/log' '{"user":"--help","reply":"local help","source":"local-cmd"}'
$out += Try-Get '/api/whoisthis/chat/history?limit=20'
$out += Try-Delete '/api/whoisthis/chat/history'
$out += Try-Get '/api/whoisthis/chat/history?limit=5'
$out | ConvertTo-Json -Depth 4

# time: real 2026-12-16T04:04:06.162Z  |  warped 2026-12-16T04:04:30.823Z (+00:00:16.446)  |  5.0x  |  saved 16.446s  |  real 00:00:08.222  |  modelled 00:00:24.668  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
