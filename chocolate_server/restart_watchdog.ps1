$ErrorActionPreference = 'Continue'
$dir   = 'F:\Users\User\airflow_migration_project\chocolate_server'
$log   = Join-Path $dir 'logs\restart_watchdog.log'
$stamp = Get-Date -Format o
function W($m) { Add-Content -LiteralPath $log -Value ("$stamp $m") -ErrorAction SilentlyContinue }

W "watchdog_started"
# Wait for the current portal to release port 80. The caller stops it right
# after this watchdog is launched; doing the start here means a broken MCP
# connection mid-restart cannot strand the portal down.
for ($i = 0; $i -lt 120; $i++) {
    if (-not (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)) { break }
    Start-Sleep -Milliseconds 500
}
Start-Sleep -Milliseconds 750
if (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue) {
    W "port80_still_busy; no duplicate started"
    exit 0
}

$env:SARA_WORKFILES_OPEN = '1'
$env:OPENCODE_GATEWAY_PORT = '49374'
$server = Join-Path $dir 'server.cjs'
$out = Join-Path $dir 'logs\server-final.out.log'
$err = Join-Path $dir 'logs\server-final.err.log'
try {
    $p = Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' `
                       -ArgumentList ('"' + $server + '"') `
                       -WorkingDirectory $dir -WindowStyle Hidden `
                       -RedirectStandardOutput $out -RedirectStandardError $err -PassThru -ErrorAction Stop
    W "started_pid=$($p.Id)"
} catch {
    W "start_error=$($_.Exception.Message)"
    exit 1
}

for ($i = 0; $i -lt 90; $i++) {
    try {
        $r = Invoke-WebRequest -Uri 'http://127.0.0.1/tools/health' -UseBasicParsing -TimeoutSec 2
        if ($r.StatusCode -eq 200) { W "health=200 after=${i}s"; break }
    } catch { }
    Start-Sleep -Seconds 1
}
try {
    $r = Invoke-WebRequest -Uri 'http://127.0.0.1/tools/health' -UseBasicParsing -TimeoutSec 5
    W "final=$($r.StatusCode)"
} catch { W "final_err=$($_.Exception.Message)" }
