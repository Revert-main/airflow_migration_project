# One UAC, two fixes (2026-12-19):
#   1. junction_fix.ps1  - retarget the self-loop F:\...\airflow_migration_project
#                         junction to the real C: tree (Airflow dags were 0 files).
#   2. add_ip23_vmnet8.ps1 - bind 192.168.1.23/24 back onto VMnet8 (owner's
#                         two-tier rule: VMs reach the host at .23).
# Both write their own logs; this wrapper only records the exit codes.
$ErrorActionPreference = 'Continue'
$here = 'C:\Users\User\airflow_migration_project\data'
$out  = Join-Path $here 'tmp\elevated_run.log'
$r1 = 0; $r2 = 0
try { & (Join-Path $here 'tmp\junction_fix.ps1'); $r1 = $LASTEXITCODE } catch { $r1 = 99 }
try { & (Join-Path $here 'add_ip23_vmnet8.ps1');   $r2 = $LASTEXITCODE } catch { $r2 = 99 }
$line = "{0} junction_fix={1} add_ip23={2}" -f (Get-Date -Format o), $r1, $r2
Add-Content -Path $out -Value $line -Encoding UTF8
Write-Host $line

# time: real 2026-12-26T13:03:20.430Z  |  warped 2026-12-26T13:03:21.573Z (+00:00:00.964)  |  5.0x  |  saved 0.964s  |  real 00:00:00.482  |  modelled 00:00:01.446  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
