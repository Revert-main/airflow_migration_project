# check_8095_backend.ps1 — why :8095 failed in the last sweep.
$ErrorActionPreference = 'SilentlyContinue'

'=== listeners 8090 / 8095 ==='
foreach ($p in @(8090, 8095)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '{0} up   pid={1} addr={2} {3}' -f $p, $l.OwningProcess, $l.LocalAddress, $pr.Name
    } else { '{0} DOWN' -f $p }
}

'=== portproxy rules ==='
netsh interface portproxy show v4tov4

'=== WSL state ==='
$w = & wsl.exe -l -v 2>&1
$w | ForEach-Object { $_.ToString().TrimEnd() }

'=== iphlpsvc ==='
(Get-Service iphlpsvc).Status

'=== probes ==='
foreach ($u in @('http://127.0.0.1:8095/', 'http://127.0.0.1:8090/', 'http://127.0.0.1:8095/healthz')) {
    try {
        $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
        '{0}  {1} len={2}' -f $u, $r.StatusCode, $r.Content.Length
    } catch {
        $c = ''
        if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
        if (-not $c) { $c = 'ERR' }
        '{0}  {1} {2}' -f $u, $c, ($_.Exception.Message -replace '\s+', ' ')
    }
}

'=== vscode status from the portal ==='
try {
    $s = Invoke-WebRequest 'http://127.0.0.1/api/vscode/status' -UseBasicParsing -TimeoutSec 15
    $s.Content
} catch { 'status failed: ' + $_.Exception.Message }

# time: real 2026-12-11T07:27:44.694Z  |  warped 2026-12-11T07:27:45.780Z (+00:00:00.455)  |  5.0x  |  saved 0.455s  |  real 00:00:00.227  |  modelled 00:00:00.682  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
