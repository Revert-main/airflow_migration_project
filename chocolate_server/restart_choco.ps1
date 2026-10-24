# ---------------------------------------------------------------------------
# restart_choco.ps1 - fast, non-blocking restart of the Chocolate portal (server.cjs, port 80).
#
# Design goals (learned the hard way here):
#   1. FAST. No long Start-Sleep loops. This script must return in a few seconds,
#      otherwise every restart looks like a hang to the caller.
#   2. NO health gate inside. Polling for 20s just delays the shell. Callers that
#      care about readiness should check /api/botjoy/health themselves, afterwards.
#   3. kill -> confirm port free -> Start-Process -> return. Starting before the
#      old instance is dead leaves the new process dying with EADDRINUSE while the
#      OLD build keeps serving port 80, which looks like a successful restart but
#      is running stale code.
#   4. Never use cmd `start /b ... >> log` -- it fails here with
#      "Input redirection is not supported" and silently launches nothing.
# ---------------------------------------------------------------------------
$ErrorActionPreference = 'SilentlyContinue'

$here     = Split-Path -Parent $MyInvocation.MyCommand.Path
$nodeExe  = 'C:\Program Files\nodejs\node.exe'
$serverJs = Join-Path $here 'server.cjs'
$stamp    = Get-Date -Format 'HHmmss'
$logDir   = Join-Path $here 'logs'
New-Item -ItemType Directory -Path $logDir -Force | Out-Null
$outLog   = Join-Path $logDir "server-$stamp.out.log"
$errLog   = Join-Path $logDir "server-$stamp.err.log"
$diagLog  = Join-Path $logDir "restart-diag.txt"

# Every Stop-Process below is wrapped in try/catch with SilentlyContinue, which
# is correct for a restart but useless for a restart that silently does nothing.
# So the script also writes what it could SEE and what it could DO. Without this
# the only signal was the caller's exit code, which said "port busy" and nothing
# about whether the kill was even attempted or merely refused.
function Diag($m) {
    $line = '{0} [{1}] {2}' -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $PID, $m
    Add-Content -Path $diagLog -Value $line -Encoding UTF8
    Write-Output $line
}

function Port80Free { -not (Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue) }

Diag '--- restart attempt begin ---'
$who = [Security.Principal.WindowsIdentity]::GetCurrent()
$prin = New-Object Security.Principal.WindowsPrincipal($who)
$elev = $prin.IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
Diag ('user=' + $env:USERNAME + ' session=' + (Get-Process -Id $PID).SessionId + ' elevation=' + $elev)

# ---- what can this token actually see? ----
$ports = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
Diag ('port80 listeners visible: ' + $ports.Count)
foreach ($p in $ports) {
    Diag ('  owner pid=' + $p.OwningProcess + ' addr=' + $p.LocalAddress)
}

$nodes = @(Get-CimInstance Win32_Process -Filter "Name = 'node.exe'" -ErrorAction SilentlyContinue)
$withCl = @($nodes | Where-Object { $_.CommandLine })
$portalMatches = @($nodes | Where-Object { $_.CommandLine -like '*server.cjs*' -and $_.CommandLine -notlike '*ftp_server.cjs*' -and $_.CommandLine -notlike '*Adobe*' })
Diag ('node.exe count=' + $nodes.Count + ' cmdlineVisible=' + $withCl.Count + ' server.cjs matches=' + $portalMatches.Count)
foreach ($n in $portalMatches) {
    Diag ('  match pid=' + $n.ProcessId + ' cl=' + $n.CommandLine)
}

# ---- 1. kill only the portal process (never Adobe / LM Studio node.exe) ----
$killed = 0
foreach ($n in $portalMatches) {
    try {
        Stop-Process -Id $n.ProcessId -Force -ErrorAction Stop
        $killed = $killed + 1
        Diag ('step1 killed pid ' + $n.ProcessId)
    } catch {
        Diag ('step1 REFUSED pid ' + $n.ProcessId + ': ' + $_.Exception.Message)
    }
}
if ($killed -eq 0) { Diag 'step1 killed nothing (no match, or every Stop-Process refused)' }

# ---- 1b. also kill whoever owns port 80 ----
# Under Task Scheduler's restricted token Win32_Process.CommandLine can come
# back empty, so the filter in step 1 matches nothing and the portal survives
# its own restart (task exit 2, "port 80 still occupied"). The socket owner
# needs no CommandLine to be identified, so kill by port instead as well.
foreach ($p in $ports) {
    $op = $p.OwningProcess
    if ($op -and $op -ne $PID) {
        try {
            Stop-Process -Id $op -Force -ErrorAction Stop
            Diag ('step1b killed port owner ' + $op)
        } catch {
            Diag ('step1b REFUSED port owner ' + $op + ': ' + $_.Exception.Message)
        }
    }
}

# ---- 2. brief wait for the socket to be released (max ~4s) ----
$deadline = (Get-Date).AddSeconds(4)
while ((Get-Date) -lt $deadline -and -not (Port80Free)) { Start-Sleep -Milliseconds 250 }

if (-not (Port80Free)) {
    Diag 'port still busy after 4s; retrying kill by port owner'
    $retry = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
    foreach ($p in $retry) {
        $op = $p.OwningProcess
        if ($op -and $op -ne $PID) {
            try {
                Stop-Process -Id $op -Force -ErrorAction Stop
                Diag ('retry killed ' + $op)
            } catch {
                Diag ('retry REFUSED ' + $op + ': ' + $_.Exception.Message)
            }
        }
    }
    Start-Sleep -Milliseconds 800
}

if (-not (Port80Free)) {
    $still = @(Get-NetTCPConnection -LocalPort 80 -State Listen -ErrorAction SilentlyContinue)
    foreach ($p in $still) {
        $op = $p.OwningProcess
        $proc = Get-Process -Id $op -ErrorAction SilentlyContinue
        $name = '<gone>'
        $sess = '?'
        if ($proc) { $name = $proc.ProcessName; $sess = $proc.SessionId }
        Diag ('ABORT: pid ' + $op + ' still owns port 80, name=' + $name + ' session=' + $sess)
    }
    Diag 'ABORT: port 80 still occupied'
    exit 2
}

if (-not (Test-Path $nodeExe)) {
    Diag ('ABORT: node missing at ' + $nodeExe)
    exit 3
}

# ---- 3. launch detached, return immediately ----
# Keep the portal pointed at the live gateway port. start_all.ps1 applies the same
# value when the watchdog restarts the portal; a restart here must not silently use the
# default while the working gateway is elsewhere.
$env:OPENCODE_GATEWAY_PORT = '4096'
$gwProbe = New-Object System.Net.Sockets.TcpClient
try {
    $gwIar = $gwProbe.BeginConnect('127.0.0.1', 4096, $null, $null)
    if (-not $gwIar.AsyncWaitHandle.WaitOne(700, $false)) { throw 'no listener' }
    $gwProbe.EndConnect($gwIar)
} catch {
    # 4096 is dead here. Blind 4097 pointed the portal at a port nobody listens on
    # and left /api/botjoy/health ok:false (measured 2026-10-15). Use the MANAGED
    # opencode service port instead: it binds dynamic (measured 49374) and is the
    # gateway server.cjs would find itself if OPENCODE_GATEWAY_PORT were unset
    # (openCodeManagedPort). 4097 only survives when neither exists.
    $svc = Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" | Where-Object { $_.CommandLine -like '*serve*--service*' }
    $mp = 0
    if ($svc) {
        $l = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Where-Object { $_.OwningProcess -eq $svc.ProcessId } | Select-Object -First 1
        if ($l) { $mp = $l.LocalPort }
    }
    $env:OPENCODE_GATEWAY_PORT = if ($mp -gt 0) { "$mp" } else { '4097' }
    Diag ('fallback gateway port = ' + $env:OPENCODE_GATEWAY_PORT + ' (managed=' + $mp + ')')
} finally {
    $gwProbe.Close()
}
Diag ('opencode gateway port = ' + $env:OPENCODE_GATEWAY_PORT)
$proc = Start-Process -FilePath $nodeExe -ArgumentList ('"' + $serverJs + '"') `
                      -WorkingDirectory $here -WindowStyle Hidden `
                      -RedirectStandardOutput $outLog -RedirectStandardError $errLog -PassThru
Diag ('launched pid ' + $proc.Id + ' log=' + $outLog)
Diag '--- restart attempt end ---'
exit 0
