# live_values.ps1 — the values AI_SESSION_STATE.json should carry.
$ErrorActionPreference = 'SilentlyContinue'

'=== disk free ==='
Get-PSDrive -PSProvider FileSystem |
    Where-Object { $_.Used -ne $null } |
    ForEach-Object {
        '   {0}  free={1} GB  used={2} GB' -f $_.Name, [math]::Round($_.Free / 1GB, 2), [math]::Round($_.Used / 1GB, 2)
    }

'=== current pids for the services the state file names ==='
foreach ($p in @(80, 8788, 8022, 5000, 8000, 4040, 4096, 8091)) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) {
        $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l.OwningProcess)"
        '   :{0,-6} pid={1,-7} {2}' -f $p, $l.OwningProcess, $pr.Name
    } else { '   :{0,-6} DOWN' -f $p }
}

'=== ngrok url on disk ==='
(Get-Content 'F:\Users\User\airflow_migration_project\infinity_memory\ngrok_url.json' -Raw | ConvertFrom-Json).url

# time: real 2026-12-16T04:04:05.976Z  |  warped 2026-12-16T04:04:30.265Z (+00:00:16.073)  |  5.0x  |  saved 16.073s  |  real 00:00:08.036  |  modelled 00:00:24.109  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
