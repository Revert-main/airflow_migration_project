# check9.ps1 - เช็น VM system :80 + localhtml /vmmint page
$ErrorActionPreference = 'SilentlyContinue'

"== A. GET http://127.0.0.1:80/api/vmmint/status =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1:80/api/vmmint/status" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP $($r.StatusCode)"; ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 3 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: $($_.Exception.Message.Substring(0, [Math]::Min(120, $_.Exception.Message.Length)))" }

"== B. GET http://127.0.0.1:80/api/vmmint/space (disk) =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1:80/api/vmmint/space" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP $($r.StatusCode)"; ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 2 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: $($_.Exception.Message.Substring(0, [Math]::Min(120, $_.Exception.Message.Length)))" }

"== C. GET http://127.0.0.1:80/vmmint (localhtml page) =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1:80/vmmint" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP $($r.StatusCode)  bytes=$($r.RawContentLength)"; ($r.Content | Select-String -SimpleMatch 'vmmint' -Quiet) | ForEach-Object { "  contains 'vmmint'=$($_)" }
  "  title: " + ([regex]::Match($r.Content, "<title>([^<]*)</title>").Groups[1].Value)
} catch { "  FAIL: $($_.Exception.Message.Substring(0, [Math]::Min(120, $_.Exception.Message.Length)))" }

"== D. GET http://127.0.0.1/vmmint (no port) =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1/vmmint" -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
  "  HTTP $($r.StatusCode)"
} catch { "  FAIL: $($_.Exception.Message.Substring(0, [Math]::Min(120, $_.Exception.Message.Length)))" }

"== E. vmrun -T ws list =="
$out = & 'C:\Program Files\VMware\VMware Workstation\vmrun.exe' -T ws list 2>$null
if ($out) { $out.Split("`n") | ForEach-Object { "  " + $_.TrimEnd() } } else { "  (none)" }

"== F. quick dispatch smoke: POST :80/api/vmmint/job windows echo VM_SYS_CHECK_OK =="
try {
  $body = ConvertTo-Json -InputObject @{ target = "windows"; cmd = "echo VM_SYS_CHECK_OK" } -Depth 3
  $r = Invoke-WebRequest "http://127.0.0.1/api/vmmint/job" -Method POST -UseBasicParsing -TimeoutSec 45 -ContentType "application/json" -Body $body -ErrorAction Stop
  "  HTTP $($r.StatusCode)"; ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 3 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: $($_.Exception.Message.Substring(0, [Math]::Min(150, $_.Exception.Message.Length)))" }

# time: real 2026-12-16T04:04:06.357Z  |  warped 2026-12-16T04:04:31.406Z (+00:00:16.833)  |  5.0x  |  saved 16.833s  |  real 00:00:08.417  |  modelled 00:00:25.250  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
