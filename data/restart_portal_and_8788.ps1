# Restart only the two node services whose source changed; leave 8097/8098 alone.
foreach ($port in @(80, 8788)) {
  $owners = @(Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess } | Sort-Object -Unique)
  foreach ($pid_ in $owners) {
    $c = (Get-CimInstance Win32_Process -Filter "ProcessId=$pid_" -ErrorAction SilentlyContinue).CommandLine
    if ($c -like '*standalone.cjs*' -or $c -like '*chocolate_server*server.cjs*') {
      taskkill /pid $pid_ /F 2>&1 | Out-String
    } else {
      "skipping pid $pid_ on $port : $c"
    }
  }
}
Start-Sleep -Seconds 4
"80 free: " + (@(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)
"8788 free: " + (@(Get-NetTCPConnection -LocalPort 8788 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)

$node = 'C:\Program Files\nodejs\node.exe'
$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
$p = Start-Process -FilePath $node -ArgumentList '"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs"' `
      -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server' -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput 'F:\Users\User\airflow_migration_project\logs\portal-out.log' `
      -RedirectStandardError 'F:\Users\User\airflow_migration_project\logs\portal-err.log'
"portal pid=" + $p.Id
$q = Start-Process -FilePath 'F:\Program Files\whatisthis\app\node.exe' `
      -ArgumentList '"F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs"' `
      -WorkingDirectory 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis' -PassThru -WindowStyle Hidden `
      -RedirectStandardOutput 'C:\ProgramData\whatisthis\logs\manual-out.log' `
      -RedirectStandardError 'C:\ProgramData\whatisthis\logs\manual-err.log'
"whatisthis pid=" + $q.Id

# time: real 2026-12-16T04:04:06.095Z  |  warped 2026-12-16T04:04:30.622Z (+00:00:16.311)  |  5.0x  |  saved 16.311s  |  real 00:00:08.155  |  modelled 00:00:24.467  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
