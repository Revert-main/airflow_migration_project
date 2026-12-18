# check8.ps1 - kill :80 node, wait respawn, test dispatchers (Mint + Windows)
$ErrorActionPreference = 'SilentlyContinue'
function P($label) { Write-Host ("=== {0} ===" -f $label) -ForegroundColor Cyan }
function VmStatus80() {
  try { $r = Invoke-WebRequest "http://127.0.0.1/api/vmmint/status" -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop; $r.StatusCode } catch { "x" }
}

P "1. Kill node :80 (PID 36772), wait for ngrok_tunnel respawn (ensure_chocolate)"
$killed = Get-Process -Id 36772 -ErrorAction SilentlyContinue
if ($killed) { "  killing PID 36772..."; Stop-Process -Id 36772 -Force -ErrorAction SilentlyContinue } else { "  node 36772 already gone" }
$t0 = Get-Date
$up = $false
for ($i = 0; $i -lt 30; $i++) {
  Start-Sleep -Seconds 3
  $s = VmStatus80
  if ($s -eq 200) { "  :80 /api/vmmint/status -> HTTP 200 at +$(((Get-Date) - $t0).TotalSeconds.ToString('0'))s"; $up = $true; break }
}
if (-not $up) { "  WARNING: :80 did not come back within 90s" }

P "2. Dispatcher Mint: POST :80/api/vmmint/job {target: mint, cmd: echo MINT_DISPATCH_OK}"
try {
  $body = ConvertTo-Json -InputObject @{ target = "mint"; cmd = "echo MINT_DISPATCH_OK" } -Depth 3
  $r = Invoke-WebRequest "http://127.0.0.1/api/vmmint/job" -Method POST -UseBasicParsing -TimeoutSec 120 -ContentType "application/json" -Body $body -ErrorAction Stop
  "  HTTP " + $r.StatusCode
  ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 4 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(200, $_.Exception.Message.Length)) }

P "3. Dispatcher Windows: POST :80/api/vmmint/job {target: windows, cmd: echo DISPATCH_OK_WIN2}"
try {
  $body = ConvertTo-Json -InputObject @{ target = "windows"; cmd = "echo DISPATCH_OK_WIN2" } -Depth 3
  $r = Invoke-WebRequest "http://127.0.0.1/api/vmmint/job" -Method POST -UseBasicParsing -TimeoutSec 60 -ContentType "application/json" -Body $body -ErrorAction Stop
  "  HTTP " + $r.StatusCode
  ($r.Content | ConvertFrom-Json) | ConvertTo-Json -Depth 4 | ForEach-Object { "  " + $_.TrimEnd() }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(200, $_.Exception.Message.Length)) }

P "4. verify respawned node on :80 is the new build (MINT_GUEST creds present)"
$t = Get-Content -Raw "F:\Users\User\airflow_migration_project\chocolate_server\server.cjs"
"  server.cjs contains MINT_GUEST_USER='mint': " + ($t.Contains("MINT_GUEST_USER = 'mint'"))
$node = Get-Process -Id (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1).OwningProcess -ErrorAction SilentlyContinue
"  :80 node PID=" + $(if ($node) { $node.Id } else { "?" }) + " started=" + $(if ($node) { $node.StartTime.ToString('yyyy-MM-dd HH:mm') } else { "?" })

# time: real 2026-12-16T04:04:06.356Z  |  warped 2026-12-16T04:04:31.403Z (+00:00:16.831)  |  5.0x  |  saved 16.831s  |  real 00:00:08.416  |  modelled 00:00:25.247  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
