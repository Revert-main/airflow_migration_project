# vscode_health_check.ps1 — measure /vscode, :8095, and monitoring route for real.
$ErrorActionPreference = 'SilentlyContinue'

function Probe($url, $method = 'GET') {
    try {
        $r = Invoke-WebRequest -Uri $url -Method $method -UseBasicParsing -TimeoutSec 12
        $len = 0
        if ($r.Content) { $len = $r.Content.Length }
        return [pscustomobject]@{ Url = $url; Code = $r.StatusCode; Bytes = $len }
    } catch {
        $code = 'ERR'
        $resp = $_.Exception.Response
        if ($resp -and $resp.StatusCode) { $code = [int]$resp.StatusCode }
        return [pscustomobject]@{ Url = $url; Code = $code; Bytes = 0 }
    }
}

Write-Output '=== PORT LISTENERS (80 / 8095 / 8090) ==='
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { $_.LocalPort -in 80, 8095, 8090, 8091, 8788, 8022, 5000, 4096 } |
    Select-Object LocalAddress, LocalPort, OwningProcess |
    Format-Table -AutoSize | Out-String -Width 120

Write-Output '=== HTTP PROBES ==='
$probes = @(
    'http://127.0.0.1:80/api/vscode/monitoring',
    'http://192.168.137.236/api/vscode/monitoring',
    'http://127.0.0.1:80/vscode',
    'http://127.0.0.1:8095/',
    'http://127.0.0.1:8095/api/vscode/status',
    'http://127.0.0.1:8095/api/vscode/workspaces',
    'http://127.0.0.1:8095/api/vscode/extensions',
    'http://127.0.0.1:8095/api/vscode/inkscape',
    'http://127.0.0.1:8095/api/vscode/opencode',
    'http://127.0.0.1:8095/api/vscode/account'
)
$rows = foreach ($u in $probes) { Probe $u }
$rows | Format-Table -AutoSize | Out-String -Width 160

Write-Output '=== MONITORING BODY (first 1500 chars) ==='
try {
    $m = Invoke-WebRequest -Uri 'http://127.0.0.1:80/api/vscode/monitoring' -UseBasicParsing -TimeoutSec 15
    $m.Content.Substring(0, [Math]::Min(1500, $m.Content.Length))
} catch {
    Write-Output ('monitoring ERR: ' + $_.Exception.Message)
}

Write-Output '=== VSCODE PAGE MARKERS ==='
try {
    $p = Invoke-WebRequest -Uri 'http://127.0.0.1:80/vscode' -UseBasicParsing -TimeoutSec 15
    $c = $p.Content
    Write-Output ('bytes=' + $c.Length)
    Write-Output ('labMonitoring=' + $c.Contains('labMonitoring'))
    Write-Output ('vscode monitor fetch=' + $c.Contains('/api/vscode/monitoring'))
    Write-Output ('code-server marker=' + $c.Contains('code-server'))
    Write-Output ('didStartRenderer=' + $c.Contains('didStartRenderer'))
} catch {
    Write-Output ('vscode page ERR: ' + $_.Exception.Message)
}

Write-Output '=== GS PIPELINE / PS PROBE FILES ==='
$files = @(
    'F:\Users\User\airflow_migration_project\dags\gs_pipeline.ps1',
    'F:\Users\User\airflow_migration_project\dags\ps_probe.ps1',
    'F:\Users\User\airflow_migration_project\dags\ms_pipeline.ps1'
)
foreach ($f in $files) {
    if (Test-Path $f) {
        $i = Get-Item $f
        Write-Output ('OK   ' + $f + '  ' + $i.Length + ' bytes  ' + $i.LastWriteTime)
    } else {
        Write-Output ('MISS ' + $f)
    }
}

# time: real 2026-12-16T04:04:06.596Z  |  warped 2026-12-16T04:04:32.123Z (+00:00:17.311)  |  5.0x  |  saved 17.311s  |  real 00:00:08.656  |  modelled 00:00:25.967  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
