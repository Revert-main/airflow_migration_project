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

# time: real 2026-12-16T04:04:05.391Z  |  warped 2026-12-16T04:04:28.508Z (+00:00:14.901)  |  5.0x  |  saved 14.901s  |  real 00:00:07.451  |  modelled 00:00:22.352  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
