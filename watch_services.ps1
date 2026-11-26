# ============================================================================
#  watch_services.ps1 - keep the services up.
#
#  On 2026-09-29 the portal, mode-chat and the infinity api were all found stopped at the
#  same moment, with no crash log and no reboot (6h uptime). Nothing brought them back,
#  because mode-chat and the api had no autostart at all. Whether they were killed by
#  something or by hand is not knowable from what was left behind, and the answer does
#  not change what to do about it: nothing should stay down because nothing noticed.
#
#  So this watches, and restarts only what stopped answering. It never restarts something
#  that is working -- the portal takes about forty seconds to answer while it loads its
#  mail gateway and the sync index, and a watchdog that judges it by "port open" would
#  kill a healthy server on every pass.
#
#  It waits out a restart properly. A service is given ReadyTimeoutSec to come up, and
#  only counted as recovered if it then answers. Without that, a service that cannot
#  start is retried every few seconds forever and fills the log with the same failure.
#
#  Usage:
#     .\watch_services.ps1             # run until stopped (Ctrl+C)
#     .\watch_services.ps1 -Once       # one pass, for the scheduled task's first run
#     .\watch_services.ps1 -IntervalSec 60
# ============================================================================

[CmdletBinding()]
param(
    [int]$IntervalSec = 60,
    [int]$ReadyTimeoutSec = 90,
    [switch]$Once,
    [switch]$Quiet
)

$ErrorActionPreference = 'Continue'
$Project = 'F:\Users\User\airflow_migration_project'
$LogDir  = Join-Path $Project 'logs'
New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
$Log = Join-Path $LogDir 'watch_services.log'
$Reaper = Join-Path $Project 'reap_orphans.ps1'

function Say($msg) {
    # Invariant, because this box's locale is Thai and Get-Date rendered the year as 2569.
    # A log that reads "2569-09-30" next to a file dated 2026-09-30 makes the reader do
    # arithmetic before they can trust anything else in the line.
    $line = '{0}  {1}' -f (Get-Date).ToString('yyyy-MM-dd HH:mm:ss', [Globalization.CultureInfo]::InvariantCulture), $msg
    # Appended, not written over: the value of a watchdog is the history, and the moment
    # a service went down is the part nobody can reconstruct afterwards.
    Add-Content -LiteralPath $Log -Value $line -Encoding UTF8
    if (-not $Quiet) { Write-Host $msg }
}

function Test-Url($url) {
    try {
        $r = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10 -ErrorAction Stop
        return ($r.StatusCode -eq 200)
    } catch { return $false }
}

# The same table start_all.ps1 uses. Only the URL matters here -- the watchdog never
# starts anything itself, it delegates to the launcher, so there is one definition of
# how a service is started and this cannot drift from it.
$Watch = @(
    @{ Name = 'chocolate';    Url = 'http://127.0.0.1/tools/health' }
    @{ Name = 'whatisthis';   Url = 'http://127.0.0.1:8788/api/botphotal/health' }
    @{ Name = 'mode-chat';    Url = 'http://127.0.0.1:8022/api/status' }
    @{ Name = 'infinity-api'; Url = 'http://127.0.0.1:5000/status' }
    @{ Name = 'public-bridge';  Url = 'http://127.0.0.1:8096/healthz' }
    @{ Name = 'code-server-8095'; Url = 'http://127.0.0.1:8095/healthz' }
    # /assistant panels are only a shell without this backend: Calc, Settings,
    # models and files all proxy here. Watch the answer, not the port.
    @{ Name = 'wtagent'; Url = 'http://127.0.0.1:8192/health' }
    # UP-0008: the stdio-only duo MCP child died with its opencode session.
    # :8193 answers only while the long-lived HTTP front over the same 20
    # handlers is alive, so it belongs in the same watch table as the others.
    @{ Name = 'duo-http'; Url = 'http://127.0.0.1:8193/health' }
    # UP-0008 follow-up: the gateway is a child of the desktop app, so it can
    # disappear without the desktop app being restarted. Its 20 duo tools and
    # the bridge config are useless while it is down. start_all now owns the
    # fixed start block, so this entry only adds the health signal.
    @{ Name = 'opencode-gateway'; Url = 'http://127.0.0.1:4096/' }
)

# Parenthesised. `Say 'a' + $x` passes the '+' as Say's second positional argument and
# prints an empty interval -- which is exactly what the first run logged, making the
# watchdog look like it had been given no interval at all.
Say ("watch started  interval={0}s  watching {1} services" -f $IntervalSec, $Watch.Count)

if ($Once) {
    $down = @($Watch | Where-Object { -not (Test-Url $_.Url) } | ForEach-Object { $_.Name })
    if ($down.Count) {
        Say ('startup check: down -> ' + ($down -join ', ') + '  handing over to start_all.ps1')
        & (Join-Path $Project 'start_all.ps1') -Quiet | Out-Null
        $still = @($Watch | Where-Object { -not (Test-Url $_.Url) } | ForEach-Object { $_.Name })
        if ($still.Count) { Say ('ERROR after start_all: ' + ($still -join ', ')) } else { Say 'startup check: all up' }
    } else {
        Say 'startup check: all up'
    }
    # Reaped at startup too, because the box may have been restarted mid-load and left
    # runners behind before anything was watching.
    if (Test-Path $Reaper) {
        $out = & $Reaper -Quiet 2>&1 | Out-String
        if ($out -match 'reaped (\d+)') { Say ('startup reap: ' + $Matches[1] + ' orphaned model runner(s) freed') }
    }
    exit 0
}

$pass = 0
while ($true) {
    $pass++

    # Orphaned model runners first, before anything else measures the machine.
    # They are the one failure that does not look like a failure: nothing is down, every
    # endpoint answers, and the box is four gigabytes slower for a reason no status page
    # reports. Two of them were found holding 12 GB on 2026-09-30. The reaper only touches
    # llama-server whose parent is gone and whose port has no client, so the live LM Studio
    # backend is never at risk.
    if (Test-Path $Reaper) {
        try {
            $out = & $Reaper -Quiet 2>&1 | Out-String
            if ($out -match 'reaped (\d+)') { Say ("REAP  " + $Matches[1] + " orphaned model runner(s) freed") }
        } catch { Say ('reaper failed: ' + $_.Exception.Message) }
    }

    # One launcher call per pass, not one per down service. start_all.ps1 walks the
    # whole service table every time, so three down services used to mean three full
    # repair rounds in a row -- and each round could kill a service the previous
    # round had just brought back. Collect the failures first, then repair once.
    $down = @($Watch | Where-Object { -not (Test-Url $_.Url) })
    if ($down.Count) {
        $names = ($down | ForEach-Object { $_.Name }) -join ', '
        Say ("DOWN  {0}  -- restarting" -f $names)
        & (Join-Path $Project 'start_all.ps1') -Quiet -ReadyTimeoutSec $ReadyTimeoutSec | Out-Null

        # Wait for the answer, not for the port. Restarting and declaring victory
        # immediately is how a watchdog ends up reporting "restarted" every minute for a
        # service that never comes back.
        $until = (Get-Date).AddSeconds($ReadyTimeoutSec)
        $still = @()
        while ((Get-Date) -lt $until) {
            $still = @($down | Where-Object { -not (Test-Url $_.Url) })
            if (-not $still.Count) { break }
            Start-Sleep -Seconds 3
        }
        if ($still.Count) {
            Say ("STILL DOWN  {0}  after {1}s  -- will try again next pass" -f (($still | ForEach-Object { $_.Name }) -join ', '), $ReadyTimeoutSec)
        } else {
            Say ("BACK  {0}  answered again after {1}s" -f $names, [int]$ReadyTimeoutSec)
        }
    }

    # A heartbeat every 5 minutes makes a stuck watcher visible in the log. The old
    # once-an-hour line could leave a wedged process looking healthy for 59 minutes.
    if ($pass % 5 -eq 0) { Say ("still watching -- pass {0}, nothing down" -f $pass) }
    Start-Sleep -Seconds $IntervalSec
}
