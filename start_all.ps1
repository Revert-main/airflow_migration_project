# ============================================================================
#  start_all.ps1 - bring the whole box up in one command.
#
#  Why this exists. On 2026-09-29 the portal, mode-chat and the infinity api were all
#  found stopped at the same moment, with no crash log and no reboot (6h uptime), so
#  nothing restarted them: mode-chat and the api have no autostart at all, and chocolate
#  only had a time trigger. The pages were never lost -- the server answering them was.
#  So the fix is not to rebuild the pages, it is to make the servers come back.
#
#  Rules this file follows, learned here the hard way:
#
#   1. IDEMPOTENT. Anything already answering is left alone. Restarting what works is how
#      a working box becomes a broken one, and it hides which service was actually down.
#   2. READY MEANS ANSWERING, NOT LISTENING. A socket can be bound before the process can
#      serve, and on this box the portal takes ~40s to answer while it loads its mail
#      gateway and the sync index. Port-open is not ready.
#   3. NO FALSE SUCCESS. The exit code is non-zero if any service failed, and the summary
#      says which. A launcher that prints "done" when half the box is down is worse than
#      one that prints nothing.
#   4. PORT-FREE BEFORE START. Starting before the old process is gone gives the new one
#      EADDRINUSE and leaves the old build serving -- which looks like a successful
#      restart while running stale code. (restart_choco.ps1 already learned this.)
#
#  Usage:
#     .\start_all.ps1              # bring everything up, wait for it
#     .\start_all.ps1 -Quiet       # only report failures
#     .\start_all.ps1 -Status      # report only, change nothing
# ============================================================================

[CmdletBinding()]
param(
    [switch]$Quiet,
    [switch]$Status,
    [int]$ReadyTimeoutSec = 90
)

$ErrorActionPreference = 'Continue'
$Project = 'C:\Users\User\airflow_migration_project'
$VenvPy  = Join-Path $Project '.venv\Scripts\python.exe'
$NodeExe = 'C:\Program Files\nodejs\node.exe'
$LogDir  = Join-Path $Project 'logs'
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null

function Say($msg) { if (-not $Quiet) { Write-Host $msg } }

# ---------------------------------------------------------------------------
# The services. One table, because a launcher that lists what it starts in three
# places is a launcher nobody can update. `url` is the request that must answer 200 --
# chosen per service, because each one has a cheap health shape and a wrong one gives
# a false failure.
# ---------------------------------------------------------------------------
$Services = @(
    @{
        Name    = 'chocolate'
        Port    = 80
        Url     = 'http://127.0.0.1/tools/health'
        Exe     = $NodeExe
        Args    = 'server.cjs'
        Dir     = (Join-Path $Project 'chocolate_server')
        Note    = 'portal + /control + /api pages'
    }
    @{
        Name    = 'whatisthis'
        Port    = 8788
        Url     = 'http://127.0.0.1:8788/assistant'
        Start   = {
            # A Windows service, not a bare process. The installed copy at
            # C:\Program Files\whatisthis is the live one, so starting a second process
            # from the project would fight it for the port and confuse the source of truth.
            $t = Get-ScheduledTask whatisthis -ErrorAction SilentlyContinue
            if ($t -and $t.State -ne 'Running') { Start-ScheduledTask whatisthis }
        }
        Note    = 'assistant + /setup'
    }
    @{
        Name    = 'mode-chat'
        Port    = 8022
        Url     = 'http://127.0.0.1:8022/api/status'
        Exe     = $VenvPy
        Args    = 'mode_chat_server.py'
        Dir     = $Project
        Note    = 'modes dev/test/prod/build/staging'
    }
    @{
        Name    = 'infinity-api'
        Port    = 5000
        Url     = 'http://127.0.0.1:5000/status'
        Exe     = $VenvPy
        Args    = 'infinity_api\api_server.py'
        Dir     = $Project
        Note    = 'the "api" system of mode-chat'
    }
    @{
        Name    = 'control-panel'
        Port    = 8000
        Url     = 'http://127.0.0.1:8000/'
        Exe     = $VenvPy
        Args    = 'auto_runner_server.py'
        Dir     = $Project
        Note    = 'auto runner control panel, LAN bind since 2026-10-16'
    }
    @{
        Name    = 'ngrok-tunnel'
        Port    = 4040
        Url     = 'http://127.0.0.1:4040/api/tunnels'
        Exe     = $VenvPy
        Args    = 'ngrok_tunnel.py'
        Dir     = $Project
        Note    = 'public tunnel + ftp 2121 keeper (ensures chocolate/ftp then ngrok http 80)'
    }
)

function Test-Ready($svc) {
    try {
        $r = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

function Port-InUse($port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}

function Start-ServiceProcess($svc) {
    # A scheduled task takes its own route; it has no Exe/Args to spawn.
    if ($svc.Start) { & $svc.Start; return }

    if (-not (Test-Path $svc.Exe)) {
        Say ("  {0}: cannot start, {1} is missing" -f $svc.Name, $svc.Exe)
        return
    }

    # 4. port free before start
    $deadline = (Get-Date).AddSeconds(6)
    while ((Get-Date) -lt $deadline -and (Port-InUse $svc.Port)) { Start-Sleep -Milliseconds 300 }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $out = Join-Path $LogDir ("{0}-{1}.out.log" -f $svc.Name, $stamp)
    $err = Join-Path $LogDir ("{0}-{1}.err.log" -f $svc.Name, $stamp)

    # The portal needs to know which port the opencode gateway is on. Normally that is the
    # default, but Windows can leave 4096 held by an orphaned listening socket attributed to
    # a pid that no longer exists, and then no gateway can bind there at all. The gateway
    # runs on OPENCODE_GATEWAY_PORT instead and the portal has to be told here — because the
    # watchdog starts the portal through this script, and a portal started without the
    # variable silently talks to the dead port and Joy stops answering. Setting it on one
    # launch path but not the other is exactly how that happens.
    # Only the portal consumes this variable. Setting it unconditionally here would also
    # leak it into every later service started by the same launcher process.
    if ($svc.Name -eq 'chocolate') {
        # Discover the gateway's real port from the running opencode process.
        # `opencode serve --service` binds a DYNAMIC port (measured: 49374), not the
        # 4096 the config suggests and not the 4097 this launcher used to guess.
        # Probing a fixed 4096/4097 pointed the portal at a dead socket, so
        # /api/servers reported opencode down and every gateway-backed page failed.
        # Ask the OS which port the opencode serve process is actually listening on.
        $env:OPENCODE_GATEWAY_PORT = '4096'
        $gwPid = (Get-Process -Name 'opencode' -ErrorAction SilentlyContinue |
                  Where-Object { $_.Path -and $_.Path -like '*@opencode*' }).Id |
                 Select-Object -First 1
        $realPort = $null
        if ($gwPid) {
            $listening = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
                         Where-Object { $_.OwningProcess -eq $gwPid -and $_.LocalAddress -eq '127.0.0.1' } |
                         Select-Object -ExpandProperty LocalPort -First 1
            if ($listening) { $realPort = $listening }
        }
        if (-not $realPort) {
            # No live process port found -- fall back to probing the conventional ports.
            foreach ($candidate in 4096, 4097, 4099) {
                $probe = New-Object System.Net.Sockets.TcpClient
                try {
                    $iar = $probe.BeginConnect('127.0.0.1', $candidate, $null, $null)
                    if (-not $iar.AsyncWaitHandle.WaitOne(700, $false)) { throw 'no listener' }
                    $probe.EndConnect($iar)
                    $realPort = $candidate
                } catch { } finally { $probe.Close() }
                if ($realPort) { break }
            }
        }
        if ($realPort) { $env:OPENCODE_GATEWAY_PORT = [string]$realPort }
    }

    try {
        Start-Process -FilePath $svc.Exe -ArgumentList $svc.Args -WorkingDirectory $svc.Dir `
            -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
    } catch {
        Say ("  {0}: could not be launched -- {1}" -f $svc.Name, $_.Exception.Message)
    }
}

# ---------------------------------------------------------------------------

Say ''
Say '=== Sara Infinity - all services ==='
Say ("  project : {0}" -f $Project)
$failed = @()

foreach ($svc in $Services) {
    $already = Test-Ready $svc

    if ($Status) {
        Say ("  {0,-12} :{1,-5} {2,-8} {3}" -f $svc.Name, $svc.Port, $(if ($already) { 'up' } else { 'DOWN' }), $svc.Note)
        if (-not $already) { $failed += $svc.Name }
        continue
    }

    if ($already) {
        Say ("  {0,-12} :{1,-5} already up        {2}" -f $svc.Name, $svc.Port, $svc.Note)
        continue
    }

    Say ("  {0,-12} :{1,-5} starting...       {2}" -f $svc.Name, $svc.Port, $svc.Note)
    Start-ServiceProcess $svc

    # 2. ready means answering
    $until = (Get-Date).AddSeconds($ReadyTimeoutSec)
    $ok = $false
    while ((Get-Date) -lt $until) {
        if (Test-Ready $svc) { $ok = $true; break }
        Start-Sleep -Seconds 2
    }

    if ($ok) {
        Say ("  {0,-12} :{1,-5} ready" -f $svc.Name, $svc.Port)
    } else {
        $failed += $svc.Name
        Say ("  {0,-12} :{1,-5} NOT READY after {2}s" -f $svc.Name, $svc.Port, $ReadyTimeoutSec) -ForegroundColor Red
        Say ("      asked {0}  nothing answered" -f $svc.Url) -ForegroundColor DarkRed
        $e = Join-Path $LogDir ("{0}-*.err.log" -f $svc.Name)
        $tail = Get-ChildItem $e -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 1
        if ($tail) { Say ("      err tail: " + $tail.FullName) -ForegroundColor DarkYellow }
    }
}

# ---------------------------------------------------------------------------
# WSL / Airflow live in the other OS, so they are a separate question. Reported, and
# started if WSL is not even up -- but the readiness of Airflow is not this script's
# business, because it takes minutes and the user does not wait for a launcher.
# ---------------------------------------------------------------------------
Say ''
Say '  --- WSL2 / Airflow ---'
# wsl --list --quiet comes back UTF-16LE, so every character is followed by a NUL.
# Matching the raw output for 'Ubuntu' therefore never succeeds and this block always
# claimed the distro was down while it was serving Airflow.
$wslRaw = (& wsl --list --quiet 2>$null | Out-String) -replace "`0", ''
$wslUp = $wslRaw -match 'Ubuntu-26\.04'
if ($wslUp) {
    $state = ((& wsl -d Ubuntu-26.04 -e bash -lc "systemctl is-active airflow-api-server 2>/dev/null" 2>$null | Out-String) -replace "`0", '').Trim()
    if ($state -eq 'active') {
        Say '  Ubuntu-26.04  running'
        Say '  airflow       active (http://localhost:8091)'
    } else {
        Say '  Ubuntu-26.04  running' 
        Say ("  airflow       unit is '{0}' -- start it with:" -f $(if ($state) { $state } else { 'not answering' })) -ForegroundColor Yellow
        Say '    wsl -d Ubuntu-26.04 -e bash -lc "systemctl restart airflow-{api-server,scheduler,triggerer,celery-worker}; systemctl --user restart airflow-{dag-processor,tunnel}"' -ForegroundColor DarkYellow
    }
} else {
    Say '  Ubuntu-26.04  NOT RUNNING' -ForegroundColor Yellow
    Say '    start it with:  wsl -d Ubuntu-26.04 -e true' -ForegroundColor DarkYellow
}

Say ''
if ($Status) {
    Say ("{0}" -f $(if ($failed.Count) { "DOWN: " + ($failed -join ', ') } else { 'all up' }))
} elseif ($failed.Count) {
    Say ("FAILED: {0} -- {1}" -f ($failed -join ', '), 'the log paths above have the reason') -ForegroundColor Red
} else {
    Say 'All services up.' -ForegroundColor Green
    Say '  portal   http://127.0.0.1/          (also /control, /api, /hub, /whoisthis)'
    Say '  airflow  http://localhost:8091'
    Say '  setup    http://127.0.0.1:8788/setup'
    Say '  music    http://127.0.0.1/ytmusic'
    Say '  watch    .\start_all.ps1 -Status'
}

exit ($(if ($failed.Count) { 1 } else { 0 }))
