# verify_after_restart.ps1 — F2 live on the /api page + full fleet sweep.
$ErrorActionPreference = 'SilentlyContinue'

function Fetch($u) {
    for ($i = 1; $i -le 4; $i++) {
        try { return (Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15).Content } catch { Start-Sleep -Milliseconds 600 }
    }
    return $null
}

'=== /api inventory page lists the new opencode routes? ==='
$c = Fetch 'http://127.0.0.1/api'
if ($c) {
    '   bytes=' + $c.Length
    foreach ($r in @('/opencode-api/api/mcp', '/opencode-api/api/skill', '/opencode-api/api/plugin', '/opencode-api/api/provider', '/opencode-api/api/config')) {
        '   {0,-32} {1}' -f $r, ($c -match [regex]::Escape($r))
    }
} else { '   /api fetch failed' }

'=== fleet sweep ==='
$urls = @(
    'http://127.0.0.1/',
    'http://127.0.0.1/vscode',
    'http://127.0.0.1/api/vscode/status',
    'http://127.0.0.1/api/vscode/monitoring',
    'http://127.0.0.1/localhtml',
    'http://127.0.0.1/opencode',
    'http://127.0.0.1/control',
    'http://127.0.0.1/opencode-api/api/plugin',
    'http://127.0.0.1/opencode-api/global/health',
    'http://127.0.0.1/tools/health',
    'http://127.0.0.1:8095/',
    'http://127.0.0.1:8022/api/status',
    'http://127.0.0.1:5000/status',
    'http://127.0.0.1:8788/assistant',
    'http://127.0.0.1:4096/app',
    'http://192.168.108.128/localhtml'
)
foreach ($u in $urls) {
    $code = 'ERR'
    for ($i = 1; $i -le 3; $i++) {
        try {
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
            $code = $r.StatusCode; break
        } catch {
            $x = ''
            if ($_.Exception.Response) { $x = [int]$_.Exception.Response.StatusCode }
            if ($x) { $code = $x; break }
            $code = 'ERR'
        }
        Start-Sleep -Milliseconds 400
    }
    '   {0,-46} {1}' -f $u, $code
}

'=== listeners ==='
foreach ($p in @(80, 8095, 5000, 8022, 8788, 4096)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '   :{0,-6} DOWN' -f $p }
}

'=== memory ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)

# time: real 2026-12-16T04:04:06.465Z  |  warped 2026-12-16T04:04:31.730Z (+00:00:17.049)  |  5.0x  |  saved 17.049s  |  real 00:00:08.525  |  modelled 00:00:25.574  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
