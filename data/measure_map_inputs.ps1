# measure_map_inputs.ps1 — inputs for the LOCALHOST_MAP refresh (E) and model check (F4).
$ErrorActionPreference = 'SilentlyContinue'

'=== ngrok url files ==='
foreach ($f in @(
        'F:\Users\User\airflow_migration_project\infinity_memory\ngrok_url.json',
        'F:\Users\User\airflow_migration_project\infinity_memory\ngrok_endpoints.json'
    )) {
    if (Test-Path $f) {
        $i = Get-Item $f
        '   ' + (Split-Path $f -Leaf) + '  (' + $i.Length + ' B, ' + $i.LastWriteTime + ')'
        Get-Content $f -Raw | ForEach-Object { '      ' + $_.Substring(0, [math]::Min(300, $_.Length)) }
    } else { '   missing: ' + $f }
}

'=== listeners (portal fleet) ==='
$ports = @(80, 4040, 2121, 2122, 2123, 2124, 5000, 8000, 8022, 8080, 8081, 8088, 8090, 8091, 8092, 8095, 8788, 4096, 4097, 4098, 4099, 4196, 5433, 6379, 8096)
foreach ($p in $ports) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    }
}

'=== gateway provider/models (F4) ==='
try {
    $r = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/provider' -UseBasicParsing -TimeoutSec 20
    '   provider HTTP ' + $r.StatusCode + ' len=' + $r.Content.Length
    $r.Content.Substring(0, [math]::Min(700, $r.Content.Length))
} catch { '   provider failed: ' + $_.Exception.Message }

'=== does the gateway serve flint-40b-free / space-bunny-free? ==='
try {
    $m = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/config' -UseBasicParsing -TimeoutSec 20
    $j = $m.Content | ConvertFrom-Json
    '   config model = ' + $j.model
} catch { '   config failed: ' + $_.Exception.Message }

# time: real 2026-12-11T07:27:44.822Z  |  warped 2026-12-11T07:27:46.163Z (+00:00:00.710)  |  5.0x  |  saved 0.710s  |  real 00:00:00.355  |  modelled 00:00:01.065  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
