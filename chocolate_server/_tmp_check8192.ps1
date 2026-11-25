$ErrorActionPreference = 'SilentlyContinue'
'--- uvicorn procs ---'
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -like '*uvicorn*8192*' } |
    ForEach-Object { "pid=$($_.ProcessId) cmd=$($_.CommandLine)" }
'--- port 8192 ---'
Get-NetTCPConnection -LocalPort 8192 -State Listen |
    ForEach-Object { "addr=$($_.LocalAddress) pid=$($_.OwningProcess)" }
'--- try spawn ---'
if (-not (Get-NetTCPConnection -LocalPort 8192 -State Listen -ErrorAction SilentlyContinue)) {
    $env:OPENCODE_GATEWAY_PORT = '49374'
    $p = Start-Process -FilePath 'F:\Users\User\airflow_migration_project\.venv\Scripts\python.exe' `
        -ArgumentList '-m','uvicorn','api.server:create_app','--factory','--host','127.0.0.1','--port','8192','--log-level','warning' `
        -WorkingDirectory 'F:\Users\User\airflow_migration_project\thiscode_agent' `
        -WindowStyle Hidden -PassThru
    "spawned pid=$($p.Id)"
    Start-Sleep -Seconds 8
    $l = Get-NetTCPConnection -LocalPort 8192 -State Listen -ErrorAction SilentlyContinue
    if ($l) { 'AFTER: listening' } else { 'AFTER: NOT listening' }
}
