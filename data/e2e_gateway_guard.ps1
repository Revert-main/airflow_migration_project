# Guard: start the unified e2e gateway (4097 cross-check, 4098 merge, 4099 unified)
# only if nothing listens there. Used by the e2e-gateway scheduled task.
#
# The idempotency test is the port, not the process: a gateway that is already
# up is the goal, and the thing that answers 4098 is the evidence. Checking for
# "a process named node" instead would stop on the portal, or on the whatisthis
# service, or on any other node on this box -- the box is mostly node.
#
# The gateway owns a child `opencode serve` (port 4095 by default, 4094 when 4095
# is taken) and kills it on exit, so a restart through this guard starts both.
# If it did not, every later boot would find 4095 held by an orphan behind a
# password that died with it.
# Probed, not literal: the tree moved F: -> C: in the 2026-12 migration and the
# other Windows boot swaps letters. Measured 2026-12-19: the F: self-loop
# junction made Test-Path fail and the gateway never started after that move.
$exe   = 'C:\Program Files\nodejs\node.exe'
$root  = 'C:\Users\User\airflow_migration_project'
if (-not (Test-Path (Join-Path $root 'unified-e2e-gateway.cjs'))) {
    foreach ($d in 'F:', 'D:', 'E:') {
        $cand = Join-Path $d 'Users\User\airflow_migration_project'
        if (Test-Path (Join-Path $cand 'unified-e2e-gateway.cjs')) { $root = $cand; break }
    }
}
$app   = Join-Path $root 'unified-e2e-gateway.cjs'
$cwd   = $root
$log   = Join-Path $root 'data\logs\e2e-gateway-guard.log'
$stamp = { (Get-Date -Format o) }

New-Item -ItemType Directory -Force -Path (Split-Path $log) | Out-Null

if (Get-NetTCPConnection -State Listen -LocalPort 4098 -ErrorAction SilentlyContinue) {
    Add-Content -Path $log -Value ("{0} port 4098 already up" -f (& $stamp))
} elseif (-not (Test-Path $exe)) {
    Add-Content -Path $log -Value ("{0} node missing at {1} -- not started" -f (& $stamp), $exe)
} elseif (-not (Test-Path $app)) {
    Add-Content -Path $log -Value ("{0} gateway missing at {1} -- not started" -f (& $stamp), $app)
} else {
    Start-Process -FilePath $exe -ArgumentList 'unified-e2e-gateway.cjs' -WorkingDirectory $cwd -WindowStyle Hidden
    # The listeners come up in well under a second; the model server behind them
    # takes a few more. Log when 4098 answers, so the log records the port being
    # real rather than the act of having tried.
    $up = $false
    foreach ($i in 1..20) {
        Start-Sleep -Milliseconds 500
        if (Get-NetTCPConnection -State Listen -LocalPort 4098 -ErrorAction SilentlyContinue) { $up = $true; break }
    }
    if ($up) {
        Add-Content -Path $log -Value ("{0} started gateway, 4098 answering" -f (& $stamp))
    } else {
        Add-Content -Path $log -Value ("{0} started gateway but 4098 did not answer in 10s" -f (& $stamp))
    }
}

# time: real 2026-12-26T13:03:20.205Z  |  warped 2026-12-26T13:03:20.898Z (+00:00:00.514)  |  5.0x  |  saved 0.514s  |  real 00:00:00.257  |  modelled 00:00:00.771  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
