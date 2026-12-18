# probe_deploy_targets.ps1 — what actually exists for the opencode deploy.
$ErrorActionPreference = 'SilentlyContinue'

$checks = [ordered]@{
    'node (C:/Program Files)'     = 'C:\Program Files\nodejs\node.exe'
    'pwsh (C:/Program Files)'     = 'C:\Program Files\PowerShell\7\pwsh.exe'
    'pyright in F npm tree'       = 'F:\Users\User\AppData\Roaming\npm\node_modules\pyright\langserver.index.js'
    'bash-ls in F npm tree'       = 'F:\Users\User\AppData\Roaming\npm\node_modules\bash-language-server\out\cli.js'
    'ts-ls in F npm tree'         = 'F:\Users\User\AppData\Roaming\npm\node_modules\typescript-language-server\lib\cli.mjs'
    'latency F: readalso'         = 'F:\Program Files\whatisthis\app\whatisthis\thiscode\lib\latency.json'
    'latency C: readalso'         = 'C:\Program Files\whatisthis\app\whatisthis\thiscode\lib\latency.json'
    'thiscode mcp F:'             = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\thiscode\mcp.cjs'
    'vm_mcp F:'                   = 'F:\Users\User\vm_mcp.py'
    'dot_mcp F:'                  = 'F:\Users\User\whatisthis\dot_mcp.py'
    'wit-core F:'                 = 'F:\Users\User\wit-core'
    'vm.password F:'              = 'F:\Users\User\.config\whatisthis\vm.password'
}
foreach ($k in $checks.Keys) {
    '{0,-28} {1}' -f $k, (Test-Path -LiteralPath $checks[$k])
}

Write-Output ''
Write-Output '=== registered plugin sources (non-builtin) + inactive ==='
$json = Get-Content 'F:\Users\User\airflow_migration_project\data\plugin_api_scan.json' -Raw | ConvertFrom-Json
$nb = @($json.data | Where-Object { $_.source.type -ne 'builtin' })
$ina = @($json.data | Where-Object { $_.state.status -ne 'active' })
'non-builtin: ' + $nb.Count
$nb | ForEach-Object { '   ' + $_.id + '  src=' + ($_.source | ConvertTo-Json -Compress) }
'inactive:    ' + $ina.Count
$ina | ForEach-Object { '   ' + $_.id + ' = ' + $_.state.status }
'warp-shaped: ' + (@($json.data | Where-Object { $_.id -match 'warp' }).Count)

Write-Output ''
Write-Output '=== scheduled tasks that start opencode ==='
Get-ScheduledTask -ErrorAction SilentlyContinue |
    Where-Object { ($_.TaskName + ' ' + $_.TaskPath) -match 'opencode' } |
    ForEach-Object {
        $i = $_ | Get-ScheduledTaskInfo
        '{0}{1}  state={2}  last={3}  result={4}' -f $_.TaskPath, $_.TaskName, $_.State, $i.LastRunTime, $i.LastTaskResult
    }

Write-Output ''
Write-Output '=== opencode version on PATH (the user-facing CLI) ==='
$cmd = Get-Command opencode -ErrorAction SilentlyContinue
if ($cmd) { 'source = ' + $cmd.Source } else { 'opencode not on PATH' }

# time: real 2026-12-16T04:04:06.056Z  |  warped 2026-12-16T04:04:30.504Z (+00:00:16.232)  |  5.0x  |  saved 16.232s  |  real 00:00:08.116  |  modelled 00:00:24.348  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
