# where_is_config.ps1 — which opencode.json does the gateway actually read?
$ErrorActionPreference = 'SilentlyContinue'

'=== opencode.json candidates ==='
foreach ($p in @(
        'F:\Users\User\airflow_migration_project\opencode.json',
        'F:\Users\User\opencode-portable\opencode.json',
        'C:\Users\This-Project\.config\opencode\opencode.json',
        'F:\Users\User\.config\opencode\opencode.json'
    )) {
    if (Test-Path $p) {
        $i = Get-Item $p
        $j = Get-Content $p -Raw | ConvertFrom-Json
        '   {0,-62} model={1}  ({2} B, {3})' -f $p, $j.model, $i.Length, $i.LastWriteTime
    } else { '   missing: ' + $p }
}

'=== env.ps1: OPENCODE_CONFIG / config refs ==='
$env = 'F:\Users\User\opencode-portable\env.ps1'
Select-String -LiteralPath $env -Pattern 'OPENCODE|CONFIG|opencode.json' |
    ForEach-Object { '   {0}: {1}' -f $_.LineNumber, $_.Line.Trim() }

'=== project dir opencode files ==='
Get-ChildItem 'F:\Users\User\airflow_migration_project' -Filter 'opencode*.json' -ErrorAction SilentlyContinue |
    ForEach-Object { '   ' + $_.Name + '  (' + $_.Length + ' B, ' + $_.LastWriteTime + ')' }

'=== gateway process env (from its own PEB is not readable; check parent chain) ==='
Get-CimInstance Win32_Process -Filter "ProcessId=7044" | ForEach-Object {
    '   pid=7044 ppid=' + $_.ParentProcessId + '  cl=' + $_.CommandLine
}

# time: real 2026-12-16T04:04:06.606Z  |  warped 2026-12-16T04:04:32.155Z (+00:00:17.333)  |  5.0x  |  saved 17.333s  |  real 00:00:08.666  |  modelled 00:00:25.999  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
