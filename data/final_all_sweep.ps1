# final_all_sweep.ps1 — every endpoint this session touched, in one pass.
$ErrorActionPreference = 'SilentlyContinue'

$urls = @(
    'http://127.0.0.1/vscode',
    'http://127.0.0.1/api/vscode/status',
    'http://127.0.0.1/api/vscode/inkscape',
    'http://127.0.0.1/api/vscode/monitoring',
    'http://127.0.0.1/localhtml',
    'http://127.0.0.1/opencode',
    'http://127.0.0.1/api/skills',
    'http://127.0.0.1/opencode-api/api/plugin',
    'http://127.0.0.1/tools/health',
    'http://127.0.0.1:8095/',
    'http://127.0.0.1:8022/api/status',
    'http://127.0.0.1:5000/status',
    'http://127.0.0.1:8788/',
    'http://127.0.0.1:4096/app',
    'http://192.168.108.128/localhtml'
)

$rows = foreach ($u in $urls) {
    try {
        $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 20 -ErrorAction Stop
        [pscustomobject]@{ Url = $u; Code = $r.StatusCode; Bytes = $r.Content.Length }
    } catch {
        $c = ''
        if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
        if (-not $c) { $c = 'ERR' }
        [pscustomobject]@{ Url = $u; Code = $c; Bytes = 0 }
    }
}
$rows | Format-Table -AutoSize | Out-String -Width 140

Write-Output '=== listeners ==='
foreach ($p in @(80, 8022, 8090, 8095, 8788, 5000, 4096, 4040, 2121)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '{0,-6} up   pid={1,-7} {2}' -f $p, $l.OwningProcess, ($pr.Name)
    } else {
        '{0,-6} DOWN' -f $p
    }
}

Write-Output ''
Write-Output '=== iphlpsvc (8095 portproxy depends on it) ==='
(Get-Service iphlpsvc).Status

Write-Output ''
Write-Output '=== memory ==='
$m = Get-CimInstance Win32_OperatingSystem
'freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2) + '  totalGB=' + [math]::Round($m.TotalVisibleMemorySize / 1MB, 2)

Write-Output ''
Write-Output '=== python MCP processes (RAM pressure) ==='
@(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match '_mcp\.py$' }).Count

# time: real 2026-12-16T04:04:05.392Z  |  warped 2026-12-16T04:04:28.511Z (+00:00:14.904)  |  5.0x  |  saved 14.904s  |  real 00:00:07.452  |  modelled 00:00:22.356  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
