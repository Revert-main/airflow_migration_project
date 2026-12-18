# acl_and_model.ps1 — write access for the files to edit + the real model list.
$ErrorActionPreference = 'SilentlyContinue'

'=== ACL access: pages/opencode.html ==='
$a = Get-Acl 'F:\Users\User\airflow_migration_project\pages\opencode.html'
$a.Access | ForEach-Object { '   {0,-45} {1,-12} {2}' -f $_.IdentityReference, $_.AccessControlType, $_.FileSystemRights }

'=== ACL access: LOCALHOST_MAP.md ==='
$a2 = Get-Acl 'F:\Users\User\airflow_migration_project\LOCALHOST_MAP.md'
$a2.Access | ForEach-Object { '   {0,-45} {1,-12} {2}' -f $_.IdentityReference, $_.AccessControlType, $_.FileSystemRights }

'=== can we actually write? (append-free probe) ==='
foreach ($p in @(
        'F:\Users\User\airflow_migration_project\pages\opencode.html',
        'F:\Users\User\airflow_migration_project\LOCALHOST_MAP.md'
    )) {
    try {
        $fs = [System.IO.File]::Open($p, 'Open', 'Write', 'None')
        $fs.Close()
        '   WRITABLE  ' + (Split-Path $p -Leaf)
    } catch {
        '   LOCKED    ' + (Split-Path $p -Leaf) + '  :: ' + $_.Exception.Message
    }
}

'=== model list from the gateway ==='
foreach ($u in @('http://127.0.0.1/opencode-api/api/model', 'http://127.0.0.1/opencode-api/api/config')) {
    for ($i = 1; $i -le 3; $i++) {
        try {
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
            $c = $r.Content
            '   ' + $u + '  HTTP ' + $r.StatusCode + ' len=' + $c.Length
            if ($u -match 'model') {
                '      ' + ($c -replace '\s+', ' ')
            } else {
                # pull every "model"-ish key out of the config blob
                $ms = [regex]::Matches($c, '"model[A-Za-z_]*"\s*:\s*"([^"]*)"')
                $seen = @{}
                foreach ($m in $ms) { if (-not $seen.ContainsKey($m.Value)) { $seen[$m.Value] = 1; '      ' + $m.Value } }
            }
            break
        } catch {
            $c = ''
            if ($_.Exception.Response) { $c = [int]$_.Exception.Response.StatusCode }
            if (-not $c) { $c = 'ERR' }
            if ($i -eq 3) { '   ' + $u + '  failed after 3: ' + $c }
            Start-Sleep -Milliseconds 600
        }
    }
}

# time: real 2026-12-16T04:04:04.446Z  |  warped 2026-12-16T04:04:25.673Z (+00:00:13.011)  |  5.0x  |  saved 13.011s  |  real 00:00:06.506  |  modelled 00:00:19.517  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
