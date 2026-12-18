# quick_health.ps1 — is the portal and gateway still alive after the RAM work?
$ErrorActionPreference = 'SilentlyContinue'

'=== listeners 80 / 4096 / 5000 / 8022 / 8788 / 8095 ==='
foreach ($p in @(80, 4096, 5000, 8022, 8788, 8095)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '   :{0,-6} DOWN' -f $p }
}

'=== probes (3 tries each) ==='
foreach ($u in @(
        'http://127.0.0.1/tools/health',
        'http://127.0.0.1/opencode-api/global/health',
        'http://127.0.0.1/opencode-api/api/plugin',
        'http://127.0.0.1:4096/app',
        'http://127.0.0.1:5000/status',
        'http://127.0.0.1:8788/assistant'
    )) {
    $line = '   ' + $u
    for ($i = 1; $i -le 3; $i++) {
        try {
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
            $line += '  try' + $i + '=' + $r.StatusCode + '(' + $r.Content.Length + 'B)'
        } catch {
            $c = ''
            if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
            if (-not $c) { $c = 'ERR' }
            $line += '  try' + $i + '=' + $c
        }
        Start-Sleep -Milliseconds 400
    }
    $line
}

'=== memory ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)

'=== opencode family ==='
Get-CimInstance Win32_Process |
    Where-Object { $_.Name -match '^OpenCode\.exe$|^opencode-cli\.exe$|^opencode\.exe$' } |
    ForEach-Object { '   {0,-16} pid={1,-6} MB={2}' -f $_.Name, $_.ProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1) }

# time: real 2026-12-16T04:04:06.080Z  |  warped 2026-12-16T04:04:30.575Z (+00:00:16.280)  |  5.0x  |  saved 16.280s  |  real 00:00:08.140  |  modelled 00:00:24.420  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
