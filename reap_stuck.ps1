# ============================================================================
#  reap_stuck.ps1 - kill TRUE orphans: processes whose parent no longer exists.
#
#  Why this exists. On 2026-12-12 the box was running 821 processes with 0.49 GB
#  of RAM free out of 15.77 GB. Doors on :80 /:8095 /:5000 were timing out and
#  localtunnel had died with "FATAL ERROR: Zone Allocation failed - process out
#  of memory". The existing reap_orphans.ps1 only covers llama-server and only
#  runs when the watchdog starts, so anything else that gets orphaned stays
#  forever.
#
#  The rule is deliberately conservative, because the processes that look
#  orphaned on this box are mostly services that are DESIGNED to outlive their
#  launcher (duo-http, chocolate server.cjs, auto_runner_server, the localtunnel
#  keeper) and the MCP servers under opencode.exe, which are all live - verified
#  on 2026-12-12 by killing one and watching opencode log
#  "mcp transport error ... exited with code 255" immediately afterwards.
#
#  A process is reaped only when ALL of these hold:
#
#   1. its parent PID no longer exists (a real orphan, not a live child)
#   2. it is older than -MinAgeMinutes (never kill something mid-spawn)
#   3. its name is not a Windows / vendor / VM process
#   4. its command line does not match a known-good service pattern
#   5. it holds no established TCP connection (a busy orphan is left alone)
#
#  Everything that is kept is reported, so a genuine problem shows up in the
#  log instead of being silently deleted.
#
#  Usage:
#     .\reap_stuck.ps1                 # reap and report
#     .\reap_stuck.ps1 -DryRun         # only report what would be killed
#     .\reap_stuck.ps1 -Quiet          # only report if something was reaped
# ============================================================================

[CmdletBinding()]
param(
    [switch]$Quiet,
    [switch]$DryRun,
    [int]$MinAgeMinutes = 10,
    [string]$LogFile = 'F:\Users\User\airflow_migration_project\logs\reap_stuck.log'
)

$ErrorActionPreference = 'Continue'
$now = Get-Date

function Say($msg) { if (-not $Quiet) { Write-Host $msg } }

function Write-Log([string]$msg) {
    try {
        $dir = Split-Path -Parent $LogFile
        if ($dir -and -not (Test-Path $dir)) { New-Item -ItemType Directory -Path $dir -Force | Out-Null }
        Add-Content -Path $LogFile -Value ("{0} {1}" -f $now.ToString('yyyy-MM-dd HH:mm:ss'), $msg) -Encoding UTF8
    } catch { }
}

# --- Windows, vendor and VM processes: never touched -------------------------
#  NOTE: matched with and WITHOUT the .exe suffix - Win32_Process.Name always
#  carries the extension, and a first draft of this list did not, which made the
#  dry run flag csrss/wininit/winlogon/explorer for reaping. Caught by -DryRun.
$AllowNames = @(
    'System', 'Registry', 'smss', 'csrss', 'wininit', 'winlogon', 'services',
    'lsass', 'fontdrvhost', 'dwm', 'MemCompression', 'svchost', 'wmiprvse',
    'SearchHost', 'SearchIndexer', 'RuntimeBroker', 'sihost', 'taskhostw',
    'ctfmon', 'explorer', 'SecurityHealthService', 'MsMpEng', 'NisSrv',
    'Secure System', 'System Idle Process',
    'firefox', 'msedgewebview2', 'vmware', 'vmware-vmx', 'vmware-authd',
    'vmware-tray', 'vmware-usbarbitrator64', 'RadeonSoftware', 'esrv',
    'IntelGraphicsSoftware', 'olkBg', 'OneDrive', 'OneDrive.Sync.Service',
    'GoogleDriveFS', 'chrome', 'msedge', 'opencode',
    # Docker Desktop's backend is spawned by its updater/CLI with a transient
    # parent; reaped 2026-12-12 09:09 it made the engine cycle start/stop
    # all morning. Its own processes may outlive any launcher.
    'Docker Desktop', 'com.docker.backend', 'com.docker.build',
    'com.docker.dev-envs', 'docker',
    # consoles are 1-4 MB each and their orphaned twins can still be attached to
    # a live console (the localtunnel keeper's, for one) - not worth the risk
    'conhost', 'cmd'
)

# --- Services designed to outlive their launcher, plus anything under opencode
$AllowCmdPatterns = @(
    'opencode',                      # gateway, TUI clients, opencode-pty
    'C:\\duo', 'duo\\http_server', 'duo\\http_bridge',   # duo-http + bridge
    'auto_runner_server',
    'server\.cjs', 'standalone\.cjs', 'ftp_server\.cjs', # portal / whatisthis / ftp
    'localtunnel', 'lt\.js',         # localtunnel keeper + tunnel itself
    'ops_mcp', 'win_mcp', 'airflow_mcp', 'airflow_mig',  # project MCP servers
    'watch_services', 'start_all', 'restart_detached', 'reap_',
    'whatisthis', 'chocolate',
    'firefox_mcp', 'firefox-launcher', 'gk_3_', 'GitKraken',
    'browse\.exe', 'mcp_proxy',
    'llama-server',                  # covered by reap_orphans.ps1 instead
    'Program Files\\(AMD|Intel|Mozilla|VMware|Google|Microsoft\.Windows)'  # vendor installs
)

$procs = @(Get-CimInstance Win32_Process -ErrorAction SilentlyContinue)
$alive = @{}
$parentBorn = @{}
foreach ($p in $procs) {
    $alive[[int]$p.ProcessId] = $true
    $parentBorn[[int]$p.ProcessId] = $p.CreationDate
}

$reaped = 0
$reapedMB = 0
$kept = @()
$examined = 0

foreach ($proc in $procs) {
    $ppid = [int]$proc.ParentProcessId
    if ($ppid -le 4) { continue }        # PID 0/4 = System Idle / System, not a parent
    # Rule 1: parent must exist AND must be older than the child. Windows recycles
    # PIDs, so a dead parent whose PID was handed to a fresh process would otherwise
    # read as "alive" - a test orphan on 2026-12-12 was missed exactly this way.
    if ($alive.ContainsKey($ppid)) {
        $pb = $parentBorn[$ppid]
        if ($pb -and $pb -le $proc.CreationDate) { continue }   # real parent, still alive
        # else: PID recycled after this child was born -> this IS an orphan
    }

    $examined++
    $pid_ = [int]$proc.ProcessId
    if ($pid_ -le 100) { continue }

    $name = $proc.Name
    $bare = $name -replace '\.exe$', ''
    if ($AllowNames -contains $name -or $AllowNames -contains $bare) { continue }   # rule 3

    $cmd = if ($proc.CommandLine) { $proc.CommandLine } else { '' }
    $skip = $false
    foreach ($pat in $AllowCmdPatterns) {
        if ($cmd -match $pat) { $skip = $true; break }
    }
    if ($skip) { continue }                           # rule 4: known service

    $live = Get-Process -Id $pid_ -ErrorAction SilentlyContinue
    if (-not $live) { continue }

    $age = $now - $proc.CreationDate
    if ($age.TotalMinutes -lt $MinAgeMinutes) {       # rule 2: too young
        $kept += "PID $pid_  $name  age $([math]::Round($age.TotalMinutes,1))m -- too young, left alone"
        continue
    }

    $conns = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
        Where-Object { $_.OwningProcess -eq $pid_ }).Count
    if ($conns -gt 0) {                               # rule 5: busy orphan
        $kept += "PID $pid_  $name  orphaned but $conns connection(s) open -- left alone"
        continue
    }

    $mb = [math]::Round($live.WS / 1MB, 0)
    $cl = ($cmd -replace '\s+', ' ')
    if ($cl.Length -gt 90) { $cl = $cl.Substring(0, 90) }

    if ($DryRun) {
        Say ("  would reap PID {0,-7} {1,-22} age {2,5:N0}m {3,4}MB  {4}" -f $pid_, $name, $age.TotalMinutes, $mb, $cl)
        continue
    }

    Say ("  reaping PID {0,-7} {1,-22} age {2,5:N0}m {3,4}MB  {4}" -f $pid_, $name, $age.TotalMinutes, $mb, $cl)
    try {
        Stop-Process -Id $pid_ -Force -ErrorAction Stop
        $reaped++
        $reapedMB += $mb
        Write-Log ("REAP pid={0} name={1} age={2:N0}m mb={3} cmd={4}" -f $pid_, $name, $age.TotalMinutes, $mb, $cl)
    } catch {
        $kept += "PID $pid_  $name  could not be killed: $($_.Exception.Message)"
    }
}

if ($examined -eq 0) { Say '  no orphans found' }

$os = Get-CimInstance Win32_OperatingSystem
$freeGB = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
$summary = "orphans=$examined reaped=$reaped freed=${reapedMB}MB freeRAM=${freeGB}GB"
Say "  $summary"
Write-Log ("SUMMARY " + $summary)

foreach ($k in $kept) { Write-Host ("  kept    " + $k) -ForegroundColor DarkGray }

exit 0
