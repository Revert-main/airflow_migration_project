# post_gateway_restart_check.ps1 — is the portal and the new gateway both alive?
$ErrorActionPreference = 'SilentlyContinue'

function Probe($u) {
    try {
        $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
        return ('{0}  {1}  len={2}' -f $u, $r.StatusCode, $r.Content.Length)
    } catch {
        $c = ''
        if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
        if (-not $c) { $c = 'ERR' }
        return ('{0}  {1}  {2}' -f $u, $c, ($_.Exception.Message -replace '\s+', ' '))
    }
}

'--- portal'
Probe 'http://127.0.0.1/tools/health'
Probe 'http://127.0.0.1/api/vscode/status'
Probe 'http://127.0.0.1/localhtml'

'--- gateway direct'
Probe 'http://127.0.0.1:4096/app'
Probe 'http://127.0.0.1:4096/api/plugin'

'--- through the portal proxy'
Probe 'http://127.0.0.1/opencode-api/global/health'
Probe 'http://127.0.0.1/opencode-api/api/plugin'

'--- listeners'
foreach ($p in @(80, 4096)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '{0} up pid={1} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '{0} DOWN' -f $p }
}

'--- memory'
$m = Get-CimInstance Win32_OperatingSystem
'freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)

'--- gateway mcp children (spawned after restart)'
@(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match '_mcp\.py$' }).Count

# time: real 2026-12-16T04:04:06.039Z  |  warped 2026-12-16T04:04:30.454Z (+00:00:16.199)  |  5.0x  |  saved 16.199s  |  real 00:00:08.099  |  modelled 00:00:24.298  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
