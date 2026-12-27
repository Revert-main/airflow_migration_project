# restart_detached_helper.ps1 - kill + relaunch the Chocolate portal without
# tying the restart to the caller's connection. Started detached, this script
# owns the whole kill/wait/launch sequence so a caller that dies when port 80
# drops cannot leave the portal down.
$ErrorActionPreference = 'SilentlyContinue'
$here = 'C:\Users\User\airflow_migration_project\chocolate_server'
$log = Join-Path $here 'logs\restart-detached.txt'
function Note($s) { Add-Content -Path $log -Value ((Get-Date -Format 'yyyy-MM-dd HH:mm:ss') + ' ' + $s) }
Note '--- helper begin ---'
foreach ($c in @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)) {
    try { Stop-Process -Id $c.OwningProcess -Force -ErrorAction Stop; Note ('killed port owner ' + $c.OwningProcess) }
    catch { Note ('kill failed ' + $c.OwningProcess + ': ' + $_.Exception.Message) }
}
# A restart at 15:41 saw no port-80 listener, launched a second copy, and that
# copy exited EADDRINUSE while the old server.cjs kept serving stale code. Kill
# by command line too, so a missed port probe cannot leave the old build alive.
foreach ($p in @(Get-CimInstance Win32_Process -Filter "name='node.exe'" -ErrorAction SilentlyContinue |
                 Where-Object { $_.CommandLine -like '*server.cjs*' })) {
    try { Stop-Process -Id $p.ProcessId -Force -ErrorAction Stop; Note ('killed server.cjs pid ' + $p.ProcessId) }
    catch { Note ('kill failed pid ' + $p.ProcessId + ': ' + $_.Exception.Message) }
}
for ($i = 0; $i -lt 30; $i++) {
    if (@(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue).Count -eq 0) { break }
    Start-Sleep -Milliseconds 300
}
if (@(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue).Count -gt 0) {
    Note 'ABORT port 80 still occupied'
    Note '--- helper end ---'
    exit 2
}
# Read the live gateway registration instead of guessing. The managed service
# binds a dynamic port; the fixed-port gateway uses the registration in the
# running profile. Both are real listeners, unlike the old blind 4097 guess.
$gwPort = 0
foreach ($reg in @((Join-Path $env:USERPROFILE '.local\state\opencode\service.json'),
                   (Join-Path (Split-Path -Parent $here) 'data\opencode-state\opencode\service.json'))) {
    if (Test-Path $reg) {
        try {
            $j = Get-Content $reg -Raw | ConvertFrom-Json
            $u = [uri]$j.url
            if ($u.Port -gt 0) { $gwPort = $u.Port; break }
        } catch { }
    }
}
# A registration file can outlive the listener it names (measured 2026-12-19:
# the recorded port can be stale while the Mint SMB door 49374 still looks
# alive). Trust the registered port only when opencode really owns a listener
# there; otherwise use an opencode-owned port, then the fixed default 4096.
if ($gwPort -gt 0) {
    $gl = Get-NetTCPConnection -LocalPort $gwPort -State Listen -ErrorAction SilentlyContinue | Select-Object -First 1
    $gOwner = $null
    if ($gl) { $gOwner = Get-Process -Id $gl.OwningProcess -ErrorAction SilentlyContinue }
    if (-not ($gOwner -and $gOwner.ProcessName -like 'opencode*')) { $gwPort = 0 }
}
if ($gwPort -eq 0) {
    $ocPids = @(Get-Process -Name 'opencode' -ErrorAction SilentlyContinue | ForEach-Object { $_.Id })
    $ocPort = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
              Where-Object { $ocPids -contains $_.OwningProcess } |
              Select-Object -ExpandProperty LocalPort -First 1
    if ($ocPort) { $gwPort = $ocPort }
}
$env:OPENCODE_GATEWAY_PORT = if ($gwPort -gt 0) { [string]$gwPort } else { '4096' }
Note ('gateway port = ' + $env:OPENCODE_GATEWAY_PORT)
$env:SARA_WORKFILES_OPEN = '1'
$stamp = Get-Date -Format 'HHmmss'
$out = Join-Path $here ('logs\server-' + $stamp + '.out.log')
$err = Join-Path $here ('logs\server-' + $stamp + '.err.log')
$p = Start-Process -FilePath 'C:\Program Files\nodejs\node.exe' `
    -ArgumentList ('"' + (Join-Path $here 'server.cjs') + '"') `
    -WorkingDirectory $here -WindowStyle Hidden `
    -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
Note ('launched pid ' + $p.Id + ' out=' + $out)
Note '--- helper end ---'
