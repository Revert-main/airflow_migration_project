# probe_more.ps1 — model list, ACL, sweep log, extra ports.
$ErrorActionPreference = 'SilentlyContinue'

'=== model list probes (F4) ==='
foreach ($u in @(
        'http://127.0.0.1/opencode-api/api/model',
        'http://127.0.0.1/opencode-api/global/health',
        'http://127.0.0.1/opencode-api/api/config'
    )) {
    try {
        $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 20
        $c = $r.Content
        if ($c.Length -gt 900) { $c = $c.Substring(0, 900) + '...' }
        '   ' + $u + '  HTTP ' + $r.StatusCode + ' len=' + $r.Content.Length
        '      ' + ($c -replace '\s+', ' ')
    } catch {
        $code = ''
        if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
        if (-not $code) { $code = 'ERR' }
        '   ' + $u + '  ' + $code
    }
}

'=== ACL: server.cjs ==='
$f = 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs'
$acl = Get-Acl $f
'   Owner: ' + $acl.Owner
$acl.Access | ForEach-Object { '   {0,-45} {1,-12} {2}' -f $_.IdentityReference, $_.AccessControlType, $_.FileSystemRights }
'   current user: ' + [System.Security.Principal.WindowsIdentity]::GetCurrent().Name

'=== ACL: pages/opencode.html, LOCALHOST_MAP.md, infinity_memory/INTERRUPT_RECAP.md ==='
foreach ($p in @(
        'F:\Users\User\airflow_migration_project\pages\opencode.html',
        'F:\Users\User\airflow_migration_project\LOCALHOST_MAP.md',
        'F:\Users\User\airflow_migration_project\infinity_memory\INTERRUPT_RECAP.md'
    )) {
    $a = Get-Acl $p
    '   {0,-70} owner={1}' -f (Split-Path $p -Leaf), $a.Owner
}

'=== sweep log search ==='
foreach ($p in @(
        'F:\Users\User\airflow_migration_project\Temp\opencode\final_sweep.log',
        'C:\Users\This-Project\AppData\Local\Temp\opencode\final_sweep.log',
        'F:\Users\User\airflow_migration_project\final_sweep.log'
    )) { if (Test-Path $p) { '   FOUND ' + $p + ' (' + (Get-Item $p).Length + ' B)' } }
Get-ChildItem 'F:\Users\User\airflow_migration_project\Temp\opencode' -Filter '*sweep*' -ErrorAction SilentlyContinue |
    ForEach-Object { '   temp: ' + $_.Name + ' (' + $_.Length + ' B, ' + $_.LastWriteTime + ')' }

'=== extra ports ==='
foreach ($p in @(22, 445, 8000, 8080, 8088, 8096, 4097, 4098, 4099, 8009, 8181, 11434)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '   :{0,-6} DOWN' -f $p }
}

# time: real 2026-12-16T04:04:06.064Z  |  warped 2026-12-16T04:04:30.527Z (+00:00:16.247)  |  5.0x  |  saved 16.247s  |  real 00:00:08.124  |  modelled 00:00:24.371  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
