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

# time: real 2026-12-11T07:27:44.963Z  |  warped 2026-12-11T07:27:46.587Z (+00:00:00.993)  |  5.0x  |  saved 0.993s  |  real 00:00:00.496  |  modelled 00:00:01.489  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
