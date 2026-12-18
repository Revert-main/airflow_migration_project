# check5.ps1 - Mint dispatcher + whatisthis :8788 reachable
$ErrorActionPreference = 'SilentlyContinue'


"== 1. Mint dispatcher: POST :80/api/vmmint/job {target: mint, cmd: echo MINT_DISPATCH_OK} =="
try {
  $body = ConvertTo-Json -InputObject @{ target = "mint"; cmd = "echo MINT_DISPATCH_OK" } -Depth 3
  $r = Invoke-WebRequest "http://127.0.0.1/api/vmmint/job" -Method POST -UseBasicParsing -TimeoutSec 90 -ContentType "application/json" -Body $body -ErrorAction Stop
  "  HTTP " + $r.StatusCode
  ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 3 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(200, $_.Exception.Message.Length)) }

"== 2. whatisthis :8788 reachable? =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1:8788/assistant" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP " + $r.StatusCode + "  title=" + ([regex]::Match($r.Content, "<title>([^<]+)</title>").Groups[1].Value)
} catch { "  FAIL " + $_.Exception.Message.Substring(0, [Math]::Min(90, $_.Exception.Message.Length)) }

"== 3. :8778 still refused? =="
try { $r = Invoke-WebRequest "http://127.0.0.1:8778/" -UseBasicParsing -TimeoutSec 4 -ErrorAction Stop; "  HTTP " + $r.StatusCode }
catch { "  " + $_.Exception.Message.Substring(0, [Math]::Min(80, $_.Exception.Message.Length)) }

# time: real 2026-12-16T04:04:06.352Z  |  warped 2026-12-16T04:04:31.393Z (+00:00:16.825)  |  5.0x  |  saved 16.825s  |  real 00:00:08.412  |  modelled 00:00:25.237  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
