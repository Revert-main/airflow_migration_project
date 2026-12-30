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
    [int]$ReadyTimeoutSec = 90,
    [switch]$DryRun
)

# Single-instance lock (added 2026-12-12). A scheduled task, a manual run and
# the watchdog can all invoke this launcher at once; without a lock two runs
# race through the same table and both spawn copies of the same service. The
# lock is taken with a FileStream over a lock file held by this process, so it
# is released by the kernel when the process exits and can never go stale.
$LockFile = Join-Path $PSScriptRoot 'infinity_memory\start_all.lock'
$LockStream = $null
if (-not $DryRun -and -not $Status) {
    try {
        New-Item -ItemType Directory -Path (Split-Path $LockFile) -Force | Out-Null
        $LockStream = [System.IO.File]::Open($LockFile, [System.IO.FileMode]::OpenOrCreate,
            [System.IO.FileAccess]::ReadWrite, [System.IO.FileShare]::None)
    } catch {
        Write-Host 'start_all: another instance is already running -- exiting'
        exit 1
    }
}

$ErrorActionPreference = 'Continue'
# Roots are RESOLVED, not hardcoded: the project and the trio (screensys /
# duo / firefox-mcp) have flip-flopped C: <-> F: repeatedly, and drive letters
# differ per Windows install on this machine (measured 2026-12-18 evening:
# project + Python314 live on C:, the trio only on F: -- the opposite of that
# morning's note). A launcher with a fixed letter breaks every time the letters
# move; resolving at start survives any layout.
# History: 2026-12-17 the F: project had no .venv/start_all.ps1 and was not
# writable by BUILTIN\Users while the C: copy held every source, and the
# scheduled tasks (choco-restart, SaraInfinity-StartAll) invoke the C: copy.
function Resolve-Dir([string[]]$candidates, [string]$probeFile) {
    foreach ($c in $candidates) { if (Test-Path (Join-Path $c $probeFile)) { return $c } }
    return $candidates[0]
}
function Resolve-File([string[]]$candidates) {
    foreach ($c in $candidates) { if (Test-Path $c) { return $c } }
    return $candidates[0]
}
# $PSScriptRoot first: the launcher IS in the project, so wherever the
# folder lives now (any drive, any Windows user name) is the project -- the
# C:/F: entries only remain as probe fallbacks for a copy run from elsewhere.
# $PSScriptRoot FIRST (as the comment above promises): running the D:/E:/F:
# copy must use THAT copy's tree, not silently drive the C: one. The C:/F:
# entries below are probe fallbacks for a copy invoked from elsewhere --
# fixed 2026-12-25: the line previously listed C: twice and never put the
# script's own directory first, so a non-C: copy started C:'s services.
$Project = Resolve-Dir @($PSScriptRoot, 'C:\Users\User\airflow_migration_project', 'F:\Users\User\airflow_migration_project', 'D:\airflow_migration_project', 'E:\airflow_migration_project') 'chocolate_server\server.cjs'
$VenvPy  = Join-Path $Project '.venv\Scripts\python.exe'
$Py314   = Resolve-File @('C:\Python314\python.exe', 'F:\Python314\python.exe')
$ScreensysDir = Resolve-Dir @('C:\screensys', 'F:\screensys') 'screensys.py'
$DuoDir       = Resolve-Dir @('C:\duo', 'F:\duo') 'http_server.py'
$FirefoxDir   = Resolve-Dir @('C:\firefox-mcp', 'F:\firefox-mcp') 'firefox_http.py'
# $env:ProgramFiles follows the real Program Files even when it is not on C:.
$NodeExe = Resolve-File @((Join-Path $env:ProgramFiles 'nodejs\node.exe'), 'C:\Program Files\nodejs\node.exe', 'F:\Program Files\nodejs\node.exe')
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
        Name    = 'e2e-gateway'
        Port    = 4098
        Url     = 'http://127.0.0.1:4098/status'
        Exe     = $NodeExe
        Args    = 'e2e_gateway.cjs'
        Dir     = (Join-Path $Project 'chocolate_server')
        Note    = 'e2e doors 4097/4098/4099: status+models+real chat via opencode run'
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
        Exe     = $NodeExe
        Args    = (Join-Path $Project 'chocolate_server\whatisthis\standalone.cjs')
        Dir     = (Join-Path $Project 'chocolate_server\whatisthis')
        Note    = 'assistant + /setup (LAN bind 0.0.0.0 via WT_HOST)'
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
        Name    = 'screensys'
        Port    = 8097
        Url     = 'http://127.0.0.1:8097/status'
        Exe     = $Py314
        # The trio screensys / duo / firefox-mcp flips C: <-> F: between boots
        # (measured 2026-12-18 evening: only F:\screensys exists; that morning's
        # note said the opposite). $ScreensysDir / $Py314 resolve at start above.
        Args    = (Join-Path $ScreensysDir 'screensys.py')
        Dir     = $ScreensysDir
        Note    = 'duo eyes/hands transport; added 2026-12-12 after a port audit found it in neither this launcher nor the watchdog, so :8097 died silently. Interpreter $Py314 resolves C: then F: at start (measured 2026-12-18: C:\Python314 runs 3.14.7, F:\Python314 gone).'
    }
    @{
        Name    = 'vscode-page-8095'
        Port    = 8095
        Url     = 'http://127.0.0.1:8095/healthz'
        Start   = {
            $live = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'vscode_page_8095_proxy\.cjs' })
            if ($live.Count -gt 0) {
                # Existence is not readiness: measured 2026-12-11, the proxy held
                # :8095 with a wedged event loop -- /healthz (answered locally,
                # no upstream) timed out for 90s while this block kept returning
                # "already running" on every watchdog pass, so the service could
                # never self-heal. Reclaim only when the health answer is absent.
                $healthy = $false
                try {
                    $h = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
                    $healthy = ($h.StatusCode -eq 200)
                } catch { $healthy = $false }
                if ($healthy) {
                    Say ("  vscode-page-8095: proxy already running (pid {0}) -- not starting another" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                    return
                }
                Say ("  vscode-page-8095: reclaiming non-answering pid {0}" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                foreach ($proc in $live) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
                $freeUntil = (Get-Date).AddSeconds(6)
                while ((Get-Date) -lt $freeUntil -and (Port-InUse $svc.Port)) { Start-Sleep -Milliseconds 300 }
            }
            $script = Join-Path $Project 'chocolate_server\vscode_page_8095_proxy.cjs'
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("vscode-page-8095-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("vscode-page-8095-{0}.err.log" -f $stamp)
            Start-Process -FilePath $NodeExe -ArgumentList ('"' + $script + '"') -WorkingDirectory $Project `
                          -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'LAN view of the portal /vscode management page; code-server now binds 0.0.0.0:8090 with password auth'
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
            # the portal. Since 2026-11-30 it binds 0.0.0.0:8192 so the workbench
            # works from the real LAN IP as well as loopback.
            # Both entry spellings are live in the wild: start_all uses
            # api.server:app, ngrok_tunnel's keeper uses
            # api.server:create_app --factory. Matching only :app made a
            # healthy keeper-launched backend look absent (2026-12-08).
            $live = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'uvicorn\s+api\.server:(app|create_app)' -and $_.CommandLine -match '8192' })
            if ($live.Count -gt 0) {
                # Existence is not readiness (same lesson as vscode-page-8095
                # above): measured 2026-12-14, a uvicorn copy held :8192 with
                # 23 established connections queued and never answered
                # /health, while this block kept returning "already running"
                # on every pass, so the watchdog could never heal it. Probe
                # the health URL; reclaim only when the answer is absent.
                $healthy = $false
                try {
                    $h = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
                    $healthy = ($h.StatusCode -eq 200)
                } catch { $healthy = $false }
                if ($healthy) {
                    Say ("  wtagent: already running (pid {0}) -- not starting another" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                    return
                }
                Say ("  wtagent: reclaiming non-answering pid(s) {0}" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                foreach ($proc in $live) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
                $freeUntil = (Get-Date).AddSeconds(10)
                while ((Get-Date) -lt $freeUntil -and (Port-InUse $svc.Port)) { Start-Sleep -Milliseconds 300 }
            }
            $wd = Join-Path $Project 'thiscode_agent'
            if (-not (Test-Path (Join-Path $wd 'api\server.py'))) {
                Say ("  wtagent: backend source missing at {0}" -f $wd)
                return
            }
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("wtagent-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("wtagent-{0}.err.log" -f $stamp)
            Start-Process -FilePath $VenvPy -ArgumentList @('-m','uvicorn','api.server:app','--host','0.0.0.0','--port','8192','--log-level','info') `
                          -WorkingDirectory $wd -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'thiscode_agent backend for /assistant: calc, settings, models, files (LAN view added 2026-11-30)'
    }
    @{
        Name    = 'duo-http'
        Port    = 8193
        Url     = 'http://127.0.0.1:8193/health'
        # UP-0008: the duo tools (20 then, 26 now) used to live only in a stdio child of
        # opencode serve, so they died with that session. This is a thin HTTP
        # front over the SAME HANDLERS table in C:\duo\mcp\server.py -- no tool
        # logic is copied here. System Python is enough: both files are pure
        # standard library, and the watchdog now owns recovery for both.
        Exe     = $Py314
        Args    = (Join-Path $DuoDir 'http_server.py')
        Dir     = $DuoDir
        Note    = 'long-lived HTTP front for the 26 duo MCP tools (loopback only)'
    }
    @{
        Name    = 'firefox-http'
        Port    = 8194
        Url     = 'http://127.0.0.1:8194/health'
        # Same pattern as duo-http above (UP-0008): thin HTTP front over the
        # SAME HANDLERS table in the live firefox-mcp dir (resolved $FirefoxDir,
        # measured 2026-12-18 evening: F: side only), so the portal (Sara Modal)
        # can call the firefox-launcher tools without owning an opencode
        # session. paramiko lives in the $Py314 interpreter and is imported
        # lazily on the Mint path only.
        Exe     = $Py314
        Args    = (Join-Path $FirefoxDir 'firefox_http.py')
        Dir     = $FirefoxDir
        Note    = 'long-lived HTTP front for the 3 firefox-launcher MCP tools (loopback only)'
    }
    @{
        Name    = 'opencode-gateway'
        Port    = 4096
        Url     = 'http://127.0.0.1:4096/'
        # 2026-12-28 owner order: e2e-gateway REPLACES this old gateway. It had
        # been permanently DOWN (this table said so every -Status run), the
        # portal no longer points here (restart_choco detects the managed
        # opencode port instead -- 4096 the config suggests and not the 4097
        # this launcher used to guess), and the consumers that probed 4097-4099
        # now have a live owner (e2e_gateway.cjs). Disabled, not deleted: flip
        # this flag to bring the old bridge gateway back.
        Disabled = $true
        # The desktop parent used to be the only thing that started this service.
        # When it exited, the bridge config could be updated while the running
        # gateway kept the old stdio child: measured 2026-11-26, pid 41584 was
        # created at 17:29 while the config changed at 18:59. A manual restart
        # fixed it once; putting it in the one service table makes the watchdog
        # own recovery like every other dependency.
        Start   = {
            # The npm install moves with the account (measured: This-Project
            # lost its profile, the running gateway moved under User), so
            # resolve the current user's APPDATA first, Administrator's npm
            # copy, then User's path as the last fallback.
            $exe = Resolve-File @((Join-Path $env:APPDATA 'npm\node_modules\@opencode\cli\bin\opencode.exe'),
                                  'C:\Users\Administrator\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe',
                                  'C:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe')
            if (-not (Test-Path $exe)) {
                Say '  opencode-gateway: cannot start, opencode.exe is missing'
                return
            }
            # Reclaim only our own plain-serve children on 4096. NEVER touch a
            # `serve --service` process: that is OpenCode's managed background
            # service on 28894, and killing it kills every running session
            # (measured 2026-12-23: pid 35104 hosts this box's live sessions).
            $live = @(Get-CimInstance Win32_Process -Filter "Name='opencode.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match '\bserve\b' -and $_.CommandLine -notmatch '--service' })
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
            # Plain `serve`, NOT `--service`. --service registers as the
            # managed background service on ITS port (28894) and leaves 4096
            # refused forever: measured 2026-12-23, the watchdog restarted
            # this entry every 90s for 4+ hours (301 log lines) while never
            # creating a single opencode-gateway log file -- the Start block
            # returned before it reached Start-Process, because the port check
            # failed while `--service` held 28894. The desktop's own service
            # (28894) must stay alive; both can run side by side.
            # LAN view needs 0.0.0.0: without --hostname it binds 127.0.0.1
            # and a LAN browser gets connection refused even though loopback
            # answers. Scope it to this launch only.
            Start-Process -FilePath $exe -ArgumentList @('serve','--hostname','0.0.0.0') -WorkingDirectory $Project `
                          -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
            # serve prints a fresh password every launch, and the portal reads
            # the guard file to authenticate its health probe. If the file
            # keeps the previous launch's password every probe answers 401 and
            # the health check reports a live gateway as dead (the exact 401
            # trap documented in server.cjs OPENCODE_GUARD_PW). Sync it here so
            # every restart is self-healing.
            Start-Sleep -Seconds 3
            try {
                $m = Select-String -Path $out -Pattern 'server password (\S+)' -ErrorAction SilentlyContinue | Select-Object -Last 1
                if ($m) {
                    $pw = $m.Matches[0].Groups[1].Value
                    foreach ($f in @((Join-Path $Project 'data\opencode-gateway.current'))) {
                        try { Set-Content -Path $f -Value $pw -NoNewline -ErrorAction Stop } catch { }
                    }
                    Say '  opencode-gateway: guard password synced from launch output'
                }
            } catch { }
        }
        Note    = 'OpenCode gateway on 4096 (LAN bind); restarts the bridge-backed service when its parent exits'
    }
    @{
        Name    = 'ngrok-tunnel'
        Port    = 4040
        Url     = 'http://127.0.0.1:4040/api/tunnels'
        Exe     = $VenvPy
        Args    = 'ngrok_tunnel.py'
        Dir     = $Project
        # Re-enabled 2026-12-04: the ERR_NGROK_725 monthly quota that disabled
        # this on 2026-11-21 has reset, the authtoken still works (account
        # reachable), and infinity_memory\ngrok_domain.txt now pins the
        # account's own static domain (the old gloating-parasail-various name
        # belongs to another account now - ERR_NGROK_320).
        Note    = 'public HTTPS via ngrok static domain (ngrok_domain.txt) -> portal :80; keeper also ensures portal/ftp/whatisthis/wtagent'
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
    @{
        Name    = 'https-443'
        Port    = 443
        Url     = 'https://127.0.0.1:443/__https_health'
        # HTTPS front for the portal (added 2026-12-12). The portal is plain
        # HTTP on :80; opening https://<host-ip>/ got "actively refused"
        # because nothing listened on 443. This proxy terminates TLS with the
        # self-signed cert in chocolate_server\tls (SANs: 192.168.108.1,
        # 192.168.1.23, 127.0.0.1, This-Deke, localhost) and forwards to :80.
        Start   = {
            $live = @(Get-CimInstance Win32_Process -Filter "Name='node.exe'" -ErrorAction SilentlyContinue |
                      Where-Object { $_.CommandLine -match 'https_443_proxy\.cjs' })
            if ($live.Count -gt 0) {
                # Existence is not readiness (same lesson as vscode-page-8095
                # and wtagent): measured 2026-12-14, a proxy copy held :443
                # fully paged out and never answered __https_health while
                # this block kept returning "already running" every pass.
                $healthy = $false
                try {
                    $h = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -SkipCertificateCheck -ErrorAction Stop
                    $healthy = ($h.StatusCode -eq 200)
                } catch { $healthy = $false }
                if ($healthy) {
                    Say ("  https-443: proxy already running (pid {0}) -- not starting another" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                    return
                }
                Say ("  https-443: reclaiming non-answering pid(s) {0}" -f (($live | ForEach-Object { $_.ProcessId }) -join ','))
                foreach ($proc in $live) { Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue }
                $freeUntil = (Get-Date).AddSeconds(10)
                while ((Get-Date) -lt $freeUntil -and (Port-InUse $svc.Port)) { Start-Sleep -Milliseconds 300 }
            }
            $script = Join-Path $Project 'chocolate_server\https_443_proxy.cjs'
            $stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
            $out = Join-Path $LogDir ("https-443-{0}.out.log" -f $stamp)
            $err = Join-Path $LogDir ("https-443-{0}.err.log" -f $stamp)
            Start-Process -FilePath $NodeExe -ArgumentList ('"' + $script + '"') -WorkingDirectory (Join-Path $Project 'chocolate_server') `
                          -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err | Out-Null
        }
        Note    = 'HTTPS front for portal :80 on 443 (self-signed cert in chocolate_server\tls); https://<host-ip>/ from LAN + VMnet8'
    }
)

# Probe timeouts 30s (raised from 8s on 2026-12-14, same reason as the
# watchdog's Test-Url): a slow-but-alive service must not read as not-ready,
# or Start-ServiceProcess reclaims and kills it. Slowness under memory
# pressure is not a hang; the boot grace below is the real hang guard.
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
        # LAN-only has two sources, and both must be honoured here or this
        # service reports DOWN forever. ngrok_tunnel.py lan_only() accepts the
        # SARA_LAN_ONLY env var OR the infinity_memory\lan_only file; the owner
        # set the env var (User scope, 2026-10-22) without the file, so the
        # keeper correctly never starts the agent and :4040 never listens --
        # while this check, reading only the file, demanded a tunnel that is
        # closed by design. Measured 2026-12-13: keeper logged "LAN only: the
        # public tunnel stays closed" and -Status said DOWN in the same minute.
        $lanOnly = (Test-Path (Join-Path $Project 'infinity_memory\lan_only')) -or
                   [bool]$env:SARA_LAN_ONLY
        # The keeper process is the service; the agent on :4040 is only its
        # symptom. Judging by the port alone means a DEAD keeper with a still-
        # live agent (ngrok.exe outlives the python that spawned it) reports
        # READY forever and is never restarted -- measured 2026-12-05: the
        # ledger's last entry had gone quiet while :4040 still answered 200.
        # So: the keeper must be alive, AND when the tunnel is meant to be
        # public the agent must actually be serving this box's URL.
        $live = @(Get-CimInstance Win32_Process -Filter "Name='python.exe'" -ErrorAction SilentlyContinue |
                  Where-Object { $_.CommandLine -match 'ngrok_tunnel\.py' })
        if ($live.Count -eq 0) { return $false }
        if ($lanOnly) { return $true }
        try {
            $r = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
            if ($r.StatusCode -ne 200) { return $false }
            $j = $r.Content | ConvertFrom-Json
            # An agent with no tunnel registered is a tunnel that died: the
            # process is up, the public URL is not. Restart rather than report
            # ready -- this is the ERR_NGROK_3200 shape.
            return (@($j.tunnels).Count -gt 0)
        } catch { return $false }
    }
    if ($svc.Name -eq 'opencode-gateway') {
        # ONE definition of this name: the gateway owns the declared 4096,
        # because the portal embeds http://localhost:4096/settings (server.cjs
        # frame-src, added 2026-11-30) and the watchdog probes 4096.
        # Judging it by service.json instead (the `--service` registration,
        # measured 2026-12-17/23 on its own dynamic port 28894) made -Status
        # say UP while the watchdog said DOWN every 90s for 4+ hours (301 log
        # lines on 2026-12-23): two systems with two definitions of one name,
        # so the repair loop could never converge -- neither side was wrong
        # about its own check, they were checking different things. The
        # managed background service still runs on 28894 for OpenCode's own
        # sessions; this entry and it coexist (measured: both listen at once).
        try {
            $r = Invoke-WebRequest -Uri 'http://127.0.0.1:4096/' -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
            return ($r.StatusCode -eq 200)
        } catch { return $false }
    }
    if ($svc.Name -eq 'https-443') {
        # Self-signed cert by design (see the service entry): the check must
        # skip validation or every pass reports a healthy proxy as DOWN.
        try {
            $r = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -SkipCertificateCheck -ErrorAction Stop
            return ($r.StatusCode -eq 200 -and $r.Content -match 'https-443')
        } catch { return $false }
    }
    try {
        $r = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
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
            # Duplicate keepers are killed, not left running: a second keeper
            # holds no listen port of its own, so it looks alive while doing
            # nothing, and its children pile up as orphans. The keeper that
            # owns the single-instance lock (ngrok_tunnel.owner) is the one
            # to keep; every other copy is stopped.
            $ownerFile = Join-Path $Project 'infinity_memory\ngrok_tunnel.owner'
            $ownerPid = 0
            if (Test-Path $ownerFile) {
                try { $ownerPid = [int]((Get-Content $ownerFile -Raw).Trim()) } catch { }
            }
            $dupes = @($live | Where-Object { $_.ProcessId -ne $ownerPid })
            if ($dupes.Count) {
                Say ("  ngrok: stopping {0} duplicate keeper(s) pid {1} (lock owner pid {2})" -f $dupes.Count, (($dupes | ForEach-Object { $_.ProcessId }) -join ','), $ownerPid)
                foreach ($dp in $dupes) { Stop-Process -Id $dp.ProcessId -Force -ErrorAction SilentlyContinue }
                Start-Sleep -Milliseconds 800
            }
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
    #
    # Hardening (added 2026-12-12): an explicit port-owner match. The token
    # match above can reclaim processes that merely MENTION the script name
    # (a grep, an editor, a log reader) while the real owner of the port is a
    # child of a keeper or of a launcher that has already exited. First try the
    # owner named by the listening socket; fall back to the token match only
    # when the owner cannot be identified.
    if ($svc.Port -gt 0 -and $svc.Args -and (Port-InUse $svc.Port)) {
        # Second opinion before ANY kill. The walk's own probe (Test-Ready) can
        # fail on a single timeout while the service is merely slow: measured
        # 2026-12-26, RAM thrash (WSAETIMEDOUT storms) made a healthy screensys
        # that had been up for hours miss one 30s probe, so this block reclaimed
        # it three times in one afternoon -- each death clean, no error log, and
        # the relaunch often died with the walk under the same thrash. A copy
        # that answers now is not hung; a genuinely wedged one (the case this
        # block exists for: event loop stuck, never answers) fails this probe too.
        $secondChance = $false
        try {
            $h2 = Invoke-WebRequest -Uri $svc.Url -UseBasicParsing -TimeoutSec 30 -ErrorAction Stop
            $secondChance = ($h2.StatusCode -eq 200)
        } catch { $secondChance = $false }
        if ($secondChance) {
            Say ("  {0}: second probe answered -- alive, not reclaiming :{1}" -f $svc.Name, $svc.Port)
            return
        }
        $token = ($svc.Args -split '\s+')[0]
        $conn = Get-NetTCPConnection -State Listen -LocalPort $svc.Port -ErrorAction SilentlyContinue | Select-Object -First 1
        $targets = @()
        # Reclaim grace 300s for whatisthis/chocolate (2026-12-14): under RAM
        # thrash their first health answer takes minutes while the process is
        # healthy-but-paged-out, and a 90s grace let every manager kill fresh
        # copies mid-boot forever (measured: standalone launched 05:24:37,
        # answering, then dead with no error log by 05:27).
        $graceSec = if ($svc.Name -in 'whatisthis','chocolate') { [Math]::Max($ReadyTimeoutSec, 300) } else { $ReadyTimeoutSec }; if ($conn -and $conn.OwningProcess) {
            $owner = Get-CimInstance Win32_Process -Filter "ProcessId=$($conn.OwningProcess)" -ErrorAction SilentlyContinue
            if ($owner -and $owner.CommandLine -and $owner.CommandLine -match [regex]::Escape($token)) {
                # Boot grace (added 2026-12-13): a copy younger than the
                # ready window is still booting (the portal needs ~110 s
                # under load, whatisthis similar), not hung. Killing it on
                # every watchdog pass made both flap forever - measured
                # 2026-12-13: repeated STILL DOWN with death pid 0 while
                # each fresh copy was murdered mid-boot by the next pass.
                $ageSec = if ($owner.CreationDate) { ((Get-Date) - $owner.CreationDate).TotalSeconds } else { 9999 }
                if ($ageSec -lt $graceSec) {
                    Say ("  {0}: pid {1} still booting (age {2}s < {3}s grace) -- leaving it" -f $svc.Name, $owner.ProcessId, [int]$ageSec, $graceSec)
                    return
                }
                $targets = @($owner)
            }
        }
        if (-not $targets.Count) {
            $targets = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue |
                         Where-Object { $_.CommandLine -and $_.CommandLine -match [regex]::Escape($token) -and $_.CreationDate -and ((Get-Date) - $_.CreationDate).TotalSeconds -ge $graceSec })
        }
        foreach ($proc in $targets) {
            Say ("  {0}: reclaiming :{1} from hung pid {2}" -f $svc.Name, $svc.Port, $proc.ProcessId)
            Stop-Process -Id $proc.ProcessId -Force -ErrorAction SilentlyContinue
        }
        if ($targets.Count) { Start-Sleep -Milliseconds 800 }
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
        # Prefer the port named by opencode's own registration file. Picking the
        # first opencode process by pid chose the 4095 instance spawned by
        # unified-e2e-gateway, and service.json's password answers 401 there --
        # measured 2026-12-07: 4096 -> 200, 4095 -> 401, so /photal.json stayed
        # ok:false while the gateway was perfectly healthy.
        $regPort = 0
        try {
            $regFile = Join-Path $env:USERPROFILE '.local\state\opencode\service.json'
            $reg = Get-Content $regFile -Raw -ErrorAction Stop | ConvertFrom-Json
            if ($reg.url -match ':(\d+)$') { $regPort = [int]$Matches[1] }
        } catch { $regPort = 0 }
        if ($regPort -gt 0) {
            $ok = Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
                   Where-Object { $_.LocalPort -eq $regPort -and $_.LocalAddress -eq '127.0.0.1' } |
                   Select-Object -First 1
            if ($ok) { $realPort = $regPort }
        }
        if ($realPort) { $env:OPENCODE_GATEWAY_PORT = [string]$realPort }
        # /workfiles reads every fixed drive and is owner-or-loopback by default.
        # The owner wants it readable from any machine on this LAN-only box, so the
        # anon bypass is on here AND in chocolate_server/restart_choco.ps1 — the
        # second launch path, which would otherwise start the portal closed.
        $env:SARA_WORKFILES_OPEN = '1'
    }

    # whatisthis must bind every interface so the assistant answers on the live
    # LAN IP as well as loopback. root.cjs:67 reads WT_HOST from the environment;
    # the settings file cannot set it. Scope it to this one launch and restore
    # it afterwards so no later service inherits the variable.
    $savedWtHost = $env:WT_HOST
    $savedDuoToken = $env:DUO_HTTP_TOKEN
    $savedDuoHost = $env:DUO_HTTP_HOST
    if ($svc.Name -eq 'whatisthis') { $env:WT_HOST = '0.0.0.0' }
    if ($svc.Name -eq 'duo-http') {
        # Duo_map D-03/D-02: token first (owner-only file .duo_http_token beside
        # the live duo dir, ACL-restricted, never committed), then the routable
        # bind. If the token cannot be read the service stays on loopback --
        # http_server.py refuses a routable bind without DUO_HTTP_TOKEN (fail
        # closed). $DuoDir resolves C:/F: at start (measured 2026-12-18: token
        # only on F:\duo, C:\duo absent).
        $tokFile = Join-Path $DuoDir '.duo_http_token'
        # Get-Content returns $null when the owner-only token is unreadable from
        # this account, and .Trim() on $null throws (measured 2026-12-17). Keep
        # the fail-closed behaviour: no token -> loopback bind only.
        $tok = ''
        if (Test-Path $tokFile) {
            $raw = Get-Content $tokFile -Raw -ErrorAction SilentlyContinue
            if ($raw) { $tok = $raw.Trim() }
        }
        if ($tok) {
            $env:DUO_HTTP_TOKEN = $tok
            $env:DUO_HTTP_HOST = '0.0.0.0'
        }
    }
    try {
        Start-Process -FilePath $svc.Exe -ArgumentList $svc.Args -WorkingDirectory $svc.Dir `
            -WindowStyle Hidden -RedirectStandardOutput $out -RedirectStandardError $err
    } catch {
        Say ("  {0}: could not be launched -- {1}" -f $svc.Name, $_.Exception.Message)
    } finally {
        $env:WT_HOST = $savedWtHost
        $env:DUO_HTTP_TOKEN = $savedDuoToken
        $env:DUO_HTTP_HOST = $savedDuoHost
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

    if ($DryRun) {
        Say ("  {0,-12} :{1,-5} {2,-8} dry-run: would {3}" -f $svc.Name, $svc.Port, $(if ($already) { 'up' } else { 'DOWN' }), $(if ($already) { 'leave alone' } else { 'start' }))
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
$wslRaw = Invoke-Bounded { (& wsl --list --quiet 2>$null | Out-String) -replace [char]0, '' } 30
$wslUp = ($wslRaw -match 'Ubuntu-26\.04')
if ($wslUp) {
    $state = [string](Invoke-Bounded { (& wsl -d Ubuntu-26.04 -e bash -lc "systemctl is-active airflow-api-server 2>/dev/null" 2>$null | Out-String) -replace [char]0, '' } 30)
    $state = $state.Trim()
    if ($state -eq 'active') {
        Say '  Ubuntu-26.04  running'
        Say '  airflow       active (http://localhost:8091)'
        # Snapshot loop guard (added 2026-12-13): /airflow.json reads ONLY
        # data/airflow_snapshot.json and refuses data older than 120s, so a
        # dead loop makes the Airflow panel report unreachable while
        # Airflow itself is healthy (measured: 6h stale, loop gone, no
        # systemd unit owned it). Detached via wshell.sh run, the designed
        # restart-safe path; -Status/-DryRun only report, never launch.
        $snapState = [string](Invoke-Bounded { (& wsl -d Ubuntu-26.04 -e bash -lc "pgrep -f airflow_snapshot_loop.sh >/dev/null && echo RUNNING || echo STOPPED" 2>$null | Out-String) -replace [char]0, '' } 30)
        if ($snapState.Trim() -eq 'RUNNING') {
            Say '  snapshot loop running (/airflow.json fresh)'
        } elseif ($Status -or $DryRun) {
            Say '  snapshot loop STOPPED -- would relaunch detached (wshell.sh run)' -ForegroundColor Yellow
        } else {
            Say '  snapshot loop STOPPED -- relaunching detached (wshell.sh run)' -ForegroundColor Yellow
            $null = Invoke-Bounded { (& wsl -d Ubuntu-26.04 -e bash -lc "/mnt/c/Users/User/airflow_migration_project/tools/wshell.sh run airflow-snapshot-loop 31536000 /mnt/c/Users/User/airflow_migration_project/tools/airflow_snapshot_loop.sh" 2>$null | Out-String) } 30
        }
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

# Release the single-instance lock before exiting. The FileStream is only freed
# by the kernel when the PROCESS exits, but the watchdog runs this script
# in-process (`& start_all.ps1`), so without an explicit dispose the handle
# stays alive inside the long-lived watchdog and every later run -- manual,
# scheduled or watchdog -- fails with "another instance is already running".
# Measured 2026-12-13: watchdog pid 28080 held the lock for hours while no run
# was in progress, and the only way out was killing the watchdog.
if ($LockStream) {
    try { $LockStream.Dispose() } catch { /* already closed -- nothing to release */ }
    $LockStream = $null
}

exit ($(if ($failed.Count) { 1 } else { 0 }))

# time: real 2026-10-26T15:11:22.704Z  |  warped 2026-10-26T15:13:13.361Z (+00:01:50.658)  |  5.0x  |  saved 110.658s  |  real 00:00:55.328  |  modelled 00:02:45.986  |  timesession: saved by the session that wrote it
