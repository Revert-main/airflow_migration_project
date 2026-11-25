# fetch_plugins.ps1 — pull the live plugin list from the portal's opencode proxy.
$ErrorActionPreference = 'Stop'
$out = 'F:\Users\User\airflow_migration_project\data\plugin_api_scan.json'

$r = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/plugin' -UseBasicParsing -TimeoutSec 25
$j = $r.Content | ConvertFrom-Json
Set-Content -Path $out -Value $r.Content -Encoding UTF8

'HTTP ' + $r.StatusCode + '  bytes=' + $r.Content.Length
'location = ' + $j.location.directory
'data count = ' + @($j.data).Count

'=== ids ==='
$j.data | ForEach-Object { $_.id } | Sort-Object

'=== any warp / plugin_api shaped ids ==='
$j.data | Where-Object { $_.id -match 'warp|plugin' } | ForEach-Object { $_.id }

'=== non-builtin sources ==='
$j.data | Where-Object { $_.source.type -ne 'builtin' } |
    ForEach-Object { $_.id + '  <- ' + ($_.source | ConvertTo-Json -Compress) }

'=== inactive / disabled ==='
$j.data | Where-Object { $_.state.status -ne 'active' } |
    ForEach-Object { $_.id + ' = ' + $_.state.status }

'=== saved to ' + $out

# time: real 2026-11-25T08:34:05.298Z  |  warped 2026-11-25T08:34:48.680Z (+00:00:02.100)  |  5.0x  |  saved 2.100s  |  real 00:00:01.050  |  modelled 00:00:03.150  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
