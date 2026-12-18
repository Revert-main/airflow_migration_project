# verify_page_edits.ps1 — do the edited pages actually carry the new strings?
$ErrorActionPreference = 'SilentlyContinue'

function Fetch($u) {
    for ($i = 1; $i -le 3; $i++) {
        try { return (Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 15).Content } catch { Start-Sleep -Milliseconds 500 }
    }
    return $null
}

'=== /opencode page ==='
$c = Fetch 'http://127.0.0.1/opencode'
if ($c) {
    '   bytes=' + $c.Length
    '   has "/opencode-api/global/health"      : ' + ($c -match '/opencode-api/global/health')
    '   has legacy "/api/info" column          : ' + ($c -match "'/api/info'")
    '   has "legacy <code>/api/\* names are not proxied": ' + ($c -match 'legacy <code>/api/\*')
    '   rows in API_MAP (rough)                : ' + ([regex]::Matches($c, "/opencode-api/")).Count
} else { '   fetch failed' }

'=== /control page ==='
$c2 = Fetch 'http://127.0.0.1/control'
if ($c2) {
    '   bytes=' + $c2.Length
    '   space-bunny-free remaining : ' + ([regex]::Matches($c2, 'space-bunny-free')).Count
    '   longcat-2.5-free count     : ' + ([regex]::Matches($c2, 'longcat-2.5-free')).Count
} else { '   fetch failed' }

'=== server.cjs new LOCAL_MOUNTS lines ==='
Select-String -LiteralPath 'F:\Users\User\airflow_migration_project\chocolate_server\server.cjs' -Pattern "opencode-api/api/(mcp|skill|plugin|provider|config)'" |
    ForEach-Object { '   {0}: {1}' -f $_.LineNumber, $_.Line.Trim() }

# time: real 2026-12-16T04:04:06.555Z  |  warped 2026-12-16T04:04:32.002Z (+00:00:17.231)  |  5.0x  |  saved 17.231s  |  real 00:00:08.615  |  modelled 00:00:25.846  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
