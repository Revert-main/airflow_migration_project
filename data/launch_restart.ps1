# launch_restart.ps1 — run the canonical elevated portal restart, then report.
$ErrorActionPreference = 'Continue'

$pwsh = 'F:\Program Files\PowerShell\7\pwsh.exe'
$script = 'F:\Users\User\airflow_migration_project\chocolate_server\restart_choco.ps1'
$diag = 'F:\Users\User\airflow_migration_project\chocolate_server\logs\restart-diag.txt'

'=== before ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)
$l = Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l) { '   :80 pid=' + $l.OwningProcess } else { '   :80 DOWN' }

'=== launching elevated restart ==='
$p = Start-Process -FilePath $pwsh `
    -ArgumentList '-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', $script `
    -Verb RunAs -WindowStyle Hidden -PassThru
'   elevated pid=' + $p.Id

# give it time to kill + relaunch
Start-Sleep -Seconds 12

'=== after ==='
$l2 = Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
if ($l2) {
    $pr = Get-CimInstance Win32_Process -Filter "ProcessId=$($l2.OwningProcess)"
    '   :80 pid=' + $l2.OwningProcess + '  ' + $pr.Name
} else { '   :80 DOWN' }
$m2 = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m2.FreePhysicalMemory / 1MB, 2)

'=== diag tail ==='
if (Test-Path $diag) { Get-Content $diag -Tail 12 | ForEach-Object { '   ' + $_ } }

# time: real 2026-12-11T07:27:44.806Z  |  warped 2026-12-11T07:27:46.115Z (+00:00:00.678)  |  5.0x  |  saved 0.678s  |  real 00:00:00.339  |  modelled 00:00:01.017  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
