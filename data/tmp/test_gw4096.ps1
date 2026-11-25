$pwFile = 'F:\ProgramData\whatisthis\opencode-gateway.pw'
if (-not (Test-Path $pwFile)) { 'PW_FILE_MISSING'; exit 1 }
$pw = (Get-Content $pwFile -Raw).Trim()
if (-not $pw) { 'PW_EMPTY'; exit 1 }
$b = [Convert]::ToBase64String([Text.Encoding]::UTF8.GetBytes(':' + $pw))
try {
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:4096/api/info' -Headers @{ Authorization = "Basic $b" } -UseBasicParsing -TimeoutSec 20
  "status=$($r.StatusCode)"
  $r.Content.Substring(0, [Math]::Min(500, $r.Content.Length))
} catch {
  "ERR $($_.Exception.Message)"
}

# time: real 2026-11-25T08:34:06.975Z  |  warped 2026-11-25T08:34:53.711Z (+00:00:05.454)  |  5.0x  |  saved 5.454s  |  real 00:00:02.727  |  modelled 00:00:08.181  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
