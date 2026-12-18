$dir = "F:\Users\User\airflow_migration_project\chocolate_server"
$log = Join-Path $dir "portal.out.log"
$stamp = "F:\Users\User\airflow_migration_project\data\portal_restart_status.txt"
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

# time: real 2026-12-16T04:04:06.036Z  |  warped 2026-12-16T04:04:30.443Z (+00:00:16.191)  |  5.0x  |  saved 16.191s  |  real 00:00:08.096  |  modelled 00:00:24.287  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
