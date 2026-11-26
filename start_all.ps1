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
$Project = 'F:\Users\User\airflow_migration_project'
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
        Name    = 'public-bridge'
        Port    = 8096
        Url     = 'http://127.0.0.1:8096/healthz'
        Exe     = $NodeExe
        Args    = 'public_bridge.cjs'
        Dir     = (Join-Path $Project 'chocolate_server')
        Note    = 'Cloudflare public dispatch: /code -> code-server, /local/<key> -> allowlist, else portal'
    }
    @{
        Name    = 'whatisthis'
        Port    = 8788
        Url     = 'http://127.0.0.1:8788/api/botphotal/health'
        # Launched directly, not through the whatisthis scheduled task. Measured on
        # 2026-11-26: the task-launched node stalled before main() -- no "starting
        # whatisthis" line in service.log, CPU 0.06 s, no listener -- even after the
        # wrapper was switched to the system node. The identical script launched by
        # this path bound :8788 and answered health in 7 s. The scheduled task is
        # disabled so a logon cannot start a competing copy; this launcher and the
        # watchdog now own recovery for this service.
        Exe     = 'C:\Program Files\nodejs\node.exe'
        Args    = (Join-Path $Project 'chocolate_server\whatisthis\standalone.cjs')
        Dir     = (Join-Path $Project 'chocolate_server\whatisthis')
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
        Name    = 'vscode-page-8095'
        Port    = 8095
        Url     = 'http://127.0.0.1:8095/healthz'
        Start   = {
            $live = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'vscode_page_8095_proxy\.cjs' })
            if ($live.Count -gt 0) {
                Say ("  vscode-page-8095: proxy already running (pid {0}) -- not starting another" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                return
            }
            $script = Join-Path $Project 'chocolate_server\vscode_page_8095_proxy.cjs'
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("vscode-page-8095-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("vscode-page-8095-{0}.err.log" -f $stamp)
            Start-Process -FilePath $NodeExe -ArgumentList ('"' + $script + '"') -WorkingDirectory $Project `
                          -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'LAN view of the portal /vscode management page; code-server stays on local 127.0.0.1:8090'
    }
    @{
        Name    = 'wtagent'
        Port    = 8192
        Url     = 'http://127.0.0.1:8192/health'
        Start   = {
            # The /assistant workbench, its Calc (core/formulas.py), Settings and
            # model calls all proxy here. On 2026-11-26 it was down while the
            # portal was healthy, so every panel looked alive but no formula or
            # setting worked. Restart only this backend, never a second copy of
            # the portal, and keep it loopback-only like the original install.
            $live = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'uvicorn\s+api\.server:app' -and $_.CommandLine -match '8192' })
            if ($live.Count -gt 0) {
                Say ("  wtagent: already running (pid {0}) -- not starting another" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                return
            }
            $wd = 'D:\part2\thiscode_agent'
            if (-not (Test-Path (Join-Path $wd 'api\server.py'))) {
                Say '  wtagent: backend source missing at D:\part2\thiscode_agent'
                return
            }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("wtagent-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("wtagent-{0}.err.log" -f $stamp)
            Start-Process -FilePath $VenvPy -ArgumentList @('-m','uvicorn','api.server:app','--host','127.0.0.1','--port','8192','--log-level','info') `
                          -WorkingDirectory $wd -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'thiscode_agent backend for /assistant: calc, settings, models, files (loopback only)'
    }
    @{
        Name    = 'duo-http'
        Port    = 8193
        Url     = 'http://127.0.0.1:8193/health'
        # UP-0008: the 20 duo tools used to live only in a stdio child of
        # opencode serve, so they died with that session. This is a thin HTTP
        # front over the SAME HANDLERS table in C:\duo\mcp\server.py -- no tool
        # logic is copied here. System Python is enough: both files are pure
        # standard library, and the watchdog now owns recovery for both.
        Exe     = 'F:\Python314\python.exe'
        Args    = 'C:\duo\http_server.py'
        Dir     = 'C:\duo'
        Note    = 'long-lived HTTP front for the 20 duo MCP tools (loopback only)'
    }
    @{
        Name    = 'opencode-gateway'
        Port    = 4096
        Url     = 'http://127.0.0.1:4096/'
        # The desktop parent used to be the only thing that started this service.
        # When it exited, the bridge config could be updated while the running
        # gateway kept the old stdio child: measured 2026-11-26, pid 41584 was
        # created at 17:29 while the config changed at 18:59. A manual restart
        # fixed it once; putting it in the one service table makes the watchdog
        # own recovery like every other dependency.
        Start   = {
            $exe = 'C:\Users\This-Project\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
            if (-not (Test-Path $exe)) {
                Say '  opencode-gateway: cannot start, opencode.exe is missing'
                return
            }
            $live = @(Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -like '*serve --service*' })
            if ($live.Count -gt 0) {
                # This block only runs when Test-Ready failed, so these are
                # hung gateway processes, not healthy ones. Leaving them would
                # make every watchdog pass report the same failure.
                Say ("  opencode-gateway: reclaiming non-answering pid {0}" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                foreach ($proc in $live) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
                Start-Sleep -Seconds 3
            }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("opencode-gateway-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("opencode-gateway-{0}.err.log" -f $stamp)
            Start-Process -FilePath $exe -ArgumentList @('serve','--service') -WorkingDirectory 'C:\Program Files\WSL' `
                          -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'OpenCode gateway on 4096; restarts the bridge-backed service when its parent exits'
    }
    @{
        Name    = 'ngrok-tunnel'
        Port    = 4040
        Url     = 'http://127.0.0.1:4040/api/tunnels'
        Exe     = $VenvPy
        Args    = 'ngrok_tunnel.py'
        Dir     = $Project
        Disabled = $true
        Note    = 'DISABLED: ngrok Free quota-blocked (ERR_NGROK_725); Cloudflare keeper owns public endpoints'
    }
    @{
        Name    = 'cloudflared-tunnel'
        Port    = 0
        Url     = 'http://127.0.0.1:8096/healthz'
        Exe     = 'powershell.exe'
        Args    = '-NoProfile -ExecutionPolicy Bypass -File "' + (Join-Path $Project 'cloudflared_keeper.ps1') + '"'
        Dir     = $Project
        Note    = 'public HTTPS via localtunnel wtassistant2 -> portal :80 (cloudflared backup, bin missing)'
    }
)

function Test-Ready($svc) {
    if ($svc.Name -eq 'cloudflared-tunnel') {
        $live = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                  Where-Object { $_.CommandLine -match 'lt\.js.*--subdomain wtassistant2' -or $_.CommandLine -match 'localtunnel_keeper\.cmd' -or $_.Name -eq 'cloudflared.exe' })
        return ($live.Count -gt 0)
    }
    # ngrok-tunnel has TWO shapes of "ready", and only one of them is a port.
    # The keeper (ngrok_tunnel.py) is what this service really is; :4040 belongs to
    # the ngrok AGENT, which the keeper deliberately does not start when the owner
    # has set LAN-only (infinity_memory\lan_only, owner's choice 2026-10-22). So in
    # LAN-only mode there is no listener at all by design, and judging this service
    # by :4040 reports DOWN forever while the keeper is alive and doing its job
    # (measured 2026-11-13: keeper pid 3908 up since 01:01, -Status said DOWN).
    # The duplicate check is on the PROCESS for the same reason the start path uses
    # one: the port is the agent's, not the keeper's.
    if ($svc.Name -eq 'ngrok-tunnel') {
        $lanOnly = Test-Path (Join-Path $Project 'infinity_memory\lan_only')
        if ($lanOnly) {
            $live = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' })
            if ($live.Count -gt 0) { return $true }
        }
    }
    try {
        $r = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 8 -ErrorAction Stop
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

function Port-InUse($port) {
    return [bool](Get-NetTCPConnection -State Listen -LocalPort $port -ErrorAction SilentlyContinue)
}

function Start-ServiceProcess($svc) {
    if ($svc.Name -eq 'cloudflared-tunnel') {
        $live = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                  Where-Object { $_.CommandLine -match 'lt\.js.*--subdomain wtassistant2' -or $_.CommandLine -match 'localtunnel_keeper\.cmd' -or $_.Name -eq 'cloudflared.exe' })
        if ($live.Count -gt 0) {
            Say ("  {0}: keeper already running (pid {1}) -- not starting another" -f $svc.Name, (( $live | ForEach-Object { $_.ProcessId }) -join ','))
            return
        }
    }
    if ($svc.Name -eq 'cloudflared-tunnel') {
        $cmd = Join-Path $Project 'localtunnel_keeper.cmd'
        Start-Process -FilePath 'cmd.exe' -ArgumentList ('/c "' + $cmd + '"') -WorkingDirectory $Project -WindowStyle Hidden | Out-Null
        Say ("  {0}: localtunnel keeper started" -f $svc.Name)
        return
    }
    # A scheduled task takes its own route; it has no Exe/Args to spawn. It can
    # still hang: on 2026-11-26 the whatisthis task reported Running for over
    # 30 minutes while its node owned :8788 and never answered HTTP. The old
    # Start block saw "Running" and did nothing, so auto_supervisor reported
    # "still down" every five minutes. Stop that hung task instance before the
    # start block, then let the fixed task action create a fresh one.
    if ($svc.Start -and $svc.Port -gt 0 -and (Port-InUse $svc.Port)) {
        $task = Get-ScheduledTask -TaskName $svc.Name -ErrorAction SilentlyContinue
        $ti = Get-ScheduledTaskInfo -TaskName $svc.Name -ErrorAction SilentlyContinue
        $taskAgeSec = if ($ti -and $ti.LastRunTime) { (Get-Date) - $ti.LastRunTime | ForEach-Object { $_.TotalSeconds } } else { 0 }
        # Grace period matters: this service can need over a minute to load its
        # index on this box. Killing a task 20 s into startup just resets the
        # clock, and a watchdog that retries every 90 s can keep :8788 down
        # forever. Only an instance that has had 3 minutes and still owns the
        # port with no HTTP answer is genuinely hung.
        if ($task -and $task.State -eq 'Running' -and $taskAgeSec -gt 180) {
            Say ("  {0}: reclaiming hung scheduled task holding :{1} (age {2}s)" -f $svc.Name, $svc.Port, [int]$taskAgeSec)
            Stop-ScheduledTask -TaskName $svc.Name -ErrorAction SilentlyContinue
            $taskUntil = (Get-Date).AddSeconds(8)
            while ((Get-Date) -lt $taskUntil) {
                $task = Get-ScheduledTask -TaskName $svc.Name -ErrorAction SilentlyContinue
                if (-not $task -or $task.State -ne 'Running') { break }
                Start-Sleep -Milliseconds 300
            }
            Start-Sleep -Milliseconds 800
        }
        # Belt for the case where the task stopped but its child node survived
        # and still owns the port. Only this service's fixed script is matched.
        if (Port-InUse $svc.Port -and $svc.Name -eq 'whatisthis') {
            $stuck = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                       Where-Object { $_.CommandLine -match 'whatisthis[\\/]standalone\.cjs' })
            foreach ($proc in $stuck) {
                Say ("  {0}: reclaiming :{1} from hung pid {2}" -f $svc.Name, $svc.Port, $proc.ProcessId)
                Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
            }
            if ($stuck.Count) { Start-Sleep -Milliseconds 800 }
        }
    }
    if ($svc.Start) { & $svc.Start; return }

    if (-not (Test-Path $svc.Exe)) {
        Say ("  {0}: cannot start, {1} is missing" -f $svc.Name, $svc.Exe)
        return
    }

    # The tunnel keeper is a LOOP, not a one-shot: it never exits on its own.
    # So starting it when a copy is already running does not replace that copy,
    # it adds one more -- and each extra copy keeps its own restart grace timer,
    # so a portal outage makes every copy start a portal and they race for the
    # bind. Measured 2026-11-10: eleven keepers, eleven portals, ten of them
    # alive with no listener at all, holding half a gigabyte of RAM. The
    # duplicate check has to be on the PROCESS, because the port this service
    # is judged by (4040, ngrok's own API) belongs to the agent, not to the
    # keeper, and stays open even when the keeper that owns it is gone.
    if ($svc.Name -eq 'ngrok-tunnel') {
        $live = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                  Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' })
        if ($live.Count -gt 0) {
            Say ("  {0}: keeper already running (pid {1}) -- not starting another" -f $svc.Name, (($live | ForEach-Object { $_.ProcessId }) -join ','))
            return
        }
    }

    # 4. port free before start
    $deadline = (Get-Date).AddSeconds(6)
    while ((Get-Date) -lt $deadline -and (Port-InUse $svc.Port)) { Start-Sleep -Milliseconds 300 }

    # A listener that never answers is a hung copy of THIS service, not a reason to
    # spawn another. Measured 2026-11-26: a stuck public_bridge.cjs held :8096 while
    # every watchdog pass launched a replacement that died EADDRINUSE, and the same
    # churn repeatedly killed the whatisthis scheduled task on :8788. Reclaim the
    # port from processes running this service's own script before starting afresh.
    if ($svc.Port -gt 0 -and $svc.Args -and (Port-InUse $svc.Port)) {
        $token = ($svc.Args -split '\s+')[0]
        $stuck = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                   Where-Object { $_.CommandLine -and $_.CommandLine -match [regex]::Escape($token) })
        foreach ($proc in $stuck) {
            Say ("  {0}: reclaiming :{1} from hung pid {2}" -f $svc.Name, $svc.Port, $proc.ProcessId)
            Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
        }
        if ($stuck.Count) { Start-Sleep -Milliseconds 800 }
    }

    $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
    $out = Join-Path $LogDir ("{0}-{1}.out.log" -f $svc.Name, $stamp)
    $err = Join-Path $LogDir ("{0}-{1}.err.log" -f $svc.Name, $stamp)

    # The portal needs to know which port the opencode gateway is on. Normally that is the
    # default, but Windows can leave 4096 held by an orphaned listening socket attributed to
    # a pid that no longer exists, and then no gateway can bind there at all. The gateway
    # runs on OPENCODE_GATEWAY_PORT instead and the portal has to be told here — because the
    # watchdog starts the portal through this script, and a portal started without the
    # variable silently talks to the dead port and Photal stops answering. Setting it on one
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
        # /workfiles reads every fixed drive and is owner-or-loopback by default.
        # The owner wants it readable from any machine on this LAN-only box, so the
        # anon bypass is on here AND in chocolate_server/restart_choco.ps1 — the
        # second launch path, which would otherwise start the portal closed.
        $env:SARA_WORKFILES_OPEN = '1'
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
    if ($svc.Disabled) {
        Say ("  {0,-12} :{1,-5} disabled      {2}" -f $svc.Name, $svc.Port, $svc.Note)
        continue
    }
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
# Bound every WSL call. Measured 2026-11-25: with the host at 15.4/15.8 GB and
# vmmemWSL at 2.7 GB, 'wsl --list --quiet' hung indefinitely and start_all.ps1
# -Status never returned although all Windows services were up. A 12s cap makes
# the watch command say 'NOT ANSWERING' instead of hanging forever.
function Invoke-Bounded($block, [int]$seconds = 12) {
    $job = Start-Job -ScriptBlock $block
    if (Wait-Job $job -Timeout $seconds) { $r = Receive-Job $job }
    else { $r = $null; Stop-Job $job }
    Remove-Job $job -Force -ErrorAction SilentlyContinue
    return $r
}
$wslRaw = Invoke-Bounded { (& wsl --list --quiet 2>$null | Out-String) -replace [char]0, '' }
$wslUp = ($wslRaw -match 'Ubuntu-26\.04')
if ($wslUp) {
    $state = [string](Invoke-Bounded { (& wsl -d Ubuntu-26.04 -e bash -lc "systemctl is-active airflow-api-server 2>/dev/null" 2>$null | Out-String) -replace [char]0, '' } 12)
    $state = $state.Trim()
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

# time: real 2026-10-26T15:11:22.704Z  |  warped 2026-10-26T15:13:13.361Z (+00:01:50.658)  |  5.0x  |  saved 110.658s  |  real 00:00:55.328  |  modelled 00:02:45.986  |  timesession: saved by the session that wrote it
