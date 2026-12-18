$ErrorActionPreference = 'SilentlyContinue'
Write-Host '--- ports ---'
foreach ($p in 8080,8081) {
  $t = New-Object Net.Sockets.TcpClient
  try { $t.Connect('127.0.0.1', $p); $t.Close(); Write-Host ("port$p=OPEN") } catch { Write-Host ("port$p=CLOSED") }
}
Write-Host '--- health probes ---'
$urls = @(
  'http://127.0.0.1:8081/health',
  'http://127.0.0.1:8081/api/v1/health',
  'http://127.0.0.1:8081/api/v2/health',
  'http://127.0.0.1:8081/healthz',
  'http://127.0.0.1:8081/'
)
foreach ($u in $urls) {
  try {
    $r = Invoke-WebRequest -Uri $u -UseBasicParsing -TimeoutSec 3
    Write-Host ($u + ' => ' + $r.StatusCode)
  } catch {
    $code = $null
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    if ($code) { Write-Host ($u + ' => ' + $code) }
    else { Write-Host ($u + ' => ERR ' + $_.Exception.Message) }
  }
}
Write-Host '--- airflow procs ---'
Get-CimInstance Win32_Process | Where-Object {
  $_.CommandLine -and (
    $_.CommandLine -like '*airflow*api-server*' -or
    $_.CommandLine -like '*airflow*scheduler*' -or
    $_.CommandLine -like '*airflow*dag-processor*'
  )
} | ForEach-Object { Write-Host ('PID=' + $_.ProcessId) }
Write-Host '--- api server logs tail ---'
$api = 'F:\Users\User\airflow_migration_project\logs\airflow_api_server.err.log'
if (Test-Path $api) { Get-Content $api -Tail 30 } else { Write-Host 'no err log' }
$apiOut = 'F:\Users\User\airflow_migration_project\logs\airflow_api_server.log'
if (Test-Path $apiOut) { Write-Host '--- out ---'; Get-Content $apiOut -Tail 20 }

# time: real 2026-12-16T04:04:04.510Z  |  warped 2026-12-16T04:04:25.866Z (+00:00:13.140)  |  5.0x  |  saved 13.140s  |  real 00:00:06.570  |  modelled 00:00:19.710  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
