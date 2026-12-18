$ErrorActionPreference = 'Continue'
$proj = 'F:\Users\User\airflow_migration_project'
$node = 'C:\Program Files\nodejs\node.exe'
$old = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'chocolate_server.server\.cjs' })
foreach ($o in $old) { "stopping stale portal pid=$($o.ProcessId)"; Stop-Process -Id $o.ProcessId -Force -ErrorAction SilentlyContinue }
Start-Sleep -Seconds 2
$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
Start-Process -FilePath $node -ArgumentList "$proj\chocolate_server\server.cjs" -WorkingDirectory "$proj\chocolate_server" -WindowStyle Hidden -RedirectStandardOutput "$proj\logs\direct-restart.out.log" -RedirectStandardError "$proj\logs\direct-restart.err.log"
$ok = $false
for ($i = 0; $i -lt 30; $i++) {
    Start-Sleep -Seconds 2
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1/tools/health' -UseBasicParsing -TimeoutSec 5 -ErrorAction Stop
        if ($r.StatusCode -eq 200) { $ok = $true; break }
    } catch { }
}
"portal_ok=$ok"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | Where-Object { $_.CommandLine -match 'chocolate_server.server\.cjs' } | Select-Object ProcessId,CommandLine | Format-Table -AutoSize | Out-String

# time: real 2026-12-16T04:04:06.377Z  |  warped 2026-12-16T04:04:31.467Z (+00:00:16.874)  |  5.0x  |  saved 16.874s  |  real 00:00:08.437  |  modelled 00:00:25.311  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
