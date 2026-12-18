# vscode_localhtml_live.ps1 — does /vscode and /localhtml still work right now?
$ErrorActionPreference = 'SilentlyContinue'

function Probe($u) {
    for ($i = 1; $i -le 3; $i++) {
        try {
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
            return ('{0}  {1}  len={2}' -f $r.StatusCode, $u, $r.Content.Length)
        } catch {
            $c = ''
            if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
            if (-not $c) { $c = 'ERR' }
            if ($i -eq 3) { return ('{0}  {1}  {2}' -f $c, $u, ($_.Exception.Message -replace '\s+', ' ')) }
        }
        Start-Sleep -Milliseconds 500
    }
}

'=== vscode ==='
Probe 'http://127.0.0.1/vscode'
Probe 'http://127.0.0.1/api/vscode/status'
Probe 'http://127.0.0.1:8095/'
Probe 'http://127.0.0.1:8095/healthz'

'=== localhtml ==='
Probe 'http://127.0.0.1/localhtml'
Probe 'http://192.168.108.128/localhtml'

'=== vscode status detail ==='
try {
    $s = Invoke-WebRequest 'http://127.0.0.1/api/vscode/status' -UseBasicParsing -TimeoutSec 15
    $s.Content
} catch { '   failed' }

'=== backend (code-server) + portproxy ==='
foreach ($p in @(8090, 8095)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '   :{0,-6} DOWN' -f $p }
}
'   iphlpsvc = ' + (Get-Service iphlpsvc).Status
netsh interface portproxy show v4tov4 | Select-String '8095'

'=== memory ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)

# time: real 2026-12-16T04:04:06.598Z  |  warped 2026-12-16T04:04:32.131Z (+00:00:17.318)  |  5.0x  |  saved 17.318s  |  real 00:00:08.658  |  modelled 00:00:25.976  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
