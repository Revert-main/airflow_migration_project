# ============================================================================
#  ensure_e2e.ps1 - keep the e2e gateway doors (4097/4098/4099) answering.
#
#  Why a separate keeper: the recovery chain for everything else is
#  watch_services.ps1 (records) -> auto_supervisor DAG (start_all walk, 5 min).
#  Measured 2026-12-28 16:50: the DAG's last verdict was 06:25 -- ten hours
#  stale after the 06:26 reboot -- so NOTHING was repairing mid-session crashes,
#  and the gateway (owner order: replaces the old 4096 gateway, must be usable
#  always) cannot depend on a walker that may be down itself.
#
#  Idempotent by design (start_all's rule 1): healthy → exit quietly, no log
#  line, no restart. Down → start one node process and verify it ANSWERS
#  (start_all's rule 2: answering, not listening) before logging success.
#
#  Scheduled task `e2e-gateway-ensure`: at boot + every 5 minutes after.
# ============================================================================
$ErrorActionPreference = 'SilentlyContinue'
$here = Split-Path -Parent $MyInvocation.MyCommand.Path
$log  = Join-Path $here 'logs\e2e-ensure.log'

function Log($m) {
    try { Add-Content $log ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) } catch { }
}

function Test-E2E {
    try {
        $r = Invoke-WebRequest 'http://127.0.0.1:4098/status' -UseBasicParsing -TimeoutSec 5
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

if (Test-E2E) { exit 0 }          # healthy: quiet, no write, no restart

Log 'DOWN - starting e2e_gateway.cjs'
Start-Process node -ArgumentList 'e2e_gateway.cjs' -WorkingDirectory $here -WindowStyle Hidden

# Ready means answering: up to 60s (the portal itself takes ~40s; this one is
# ~3s, the wait only matters after a slow boot).
$ok = $false
for ($i = 0; $i -lt 12; $i++) {
    Start-Sleep -Seconds 5
    if (Test-E2E) { $ok = $true; break }
}

if ($ok) { Log 'started - /status 200' }
else     { Log 'START FAILED - no answer after 60s (port busy? node missing?)' }
