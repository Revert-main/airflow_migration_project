# Kill wsl.exe processes that have been alive too long.
#
# Why (measured 2026-12-16, three times in one session): a wsl.exe that hangs
# while connecting holds the WSL control channel, and every later `wsl --exec`
# then fails with WSAETIMEDOUT ("connected party did not properly respond").
# The Airflow status sweep and any shell work through WSL die with it. Killing
# the hung processes restored `wsl --exec` immediately all three times, and the
# hang kept coming back after Docker Desktop churn spawns parallel wsl calls.
#
# Normal wsl.exe usage here finishes in seconds (status/list/echo), so anything
# older than STALE_SECONDS is a leftover, not a real job. 180s is generous
# enough that no legitimate short command is ever caught.
#
# Task: wsl-unstick, every 5 minutes (see register_wsl_unstick.ps1).

$STALE_SECONDS = 180
$cutoff = (Get-Date).AddSeconds(-$STALE_SECONDS)
$stuck = Get-Process wsl -ErrorAction SilentlyContinue |
    Where-Object { $_.StartTime -and $_.StartTime -lt $cutoff }

if (-not $stuck) { exit 0 }

$log = 'C:\Users\User\airflow_migration_project\logs\wsl_unstick.log'
foreach ($p in $stuck) {
    $line = '[{0}] killed stale wsl.exe pid={1} age={2:n0}s' -f `
        (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $p.Id,
        ((Get-Date) - $p.StartTime).TotalSeconds
    try {
        Stop-Process -Id $p.Id -Force -ErrorAction Stop
        Add-Content -LiteralPath $log -Value $line
    } catch {
        Add-Content -LiteralPath $log -Value ($line + ' FAILED: ' + $_.Exception.Message)
    }
}
exit 0
