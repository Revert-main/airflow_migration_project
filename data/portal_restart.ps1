$dir = "C:\Users\User\airflow_migration_project\chocolate_server"
$log = Join-Path $dir "portal.out.log"
$stamp = "C:\Users\User\airflow_migration_project\data\portal_restart_status.txt"
Start-Sleep 3
$ids = @(Get-CimInstance Win32_Process | Where-Object { $_.Name -eq "node.exe" -and $_.CommandLine -match "chocolate_server" } | ForEach-Object { $_.ProcessId })
foreach ($i in $ids) { Stop-Process -Id $i -Force -ErrorAction SilentlyContinue }
Start-Sleep 2
$p = Start-Process -FilePath "C:\Program Files\nodejs\node.exe" -ArgumentList "server.cjs" -WorkingDirectory $dir -RedirectStandardOutput $log -RedirectStandardError "$log.err" -WindowStyle Hidden -PassThru
Start-Sleep 9
$listen = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.LocalPort -eq 80 })
$health = "no"
try { $health = (Invoke-WebRequest "http://127.0.0.1/api/botphotal/health" -TimeoutSec 12 -UseBasicParsing).StatusCode } catch { $health = ("fail " + $_.Exception.Message) }
Set-Content -Path $stamp -Value ("killed=" + ($ids -join ",") + " new=" + $p.Id + " port80=" + $listen.Count + " health=" + $health)

# time: real 2026-12-26T13:03:20.313Z  |  warped 2026-12-26T13:03:21.222Z (+00:00:00.729)  |  5.0x  |  saved 0.729s  |  real 00:00:00.365  |  modelled 00:00:01.094  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
