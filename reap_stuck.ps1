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
#  MCP duplicate generations (added 2026-12-13, user-approved):
#  opencode serve --service spawns a fresh stdio MCP set per session/directory
#  and never reuses classic-protocol servers (pool only shares 2026-07-28
#  servers; measured 2026-12-13 only duo + firefox-launcher qualify). Old sets
#  leak: measured 6 roots per signature under one serve parent, 10-14 procs per
#  server. Rule: group python.exe/node.exe processes by exact command line,
#  keep the NEWEST root(s) (-McpKeepRoots, default 1), and reap older roots
#  only when ALL hold: root age >= -McpDedupMinAgeMinutes (default 10), parent
#  is dead/recycled OR a watch_services/start_all spawner (a LIVE opencode
#  parent means a session is bound to that generation - never deduped, see
#  the spawner check below), and the root holds no established TCP connection.
#  The venv shim child (same command
#  line, parent = root) is not a root and is killed with its root. Fail-closed:
#  only command lines matching $McpDedupPatterns are eligible; daemon services
#  (uvicorn etc.) are never grouped. -DisableMcpDedup turns this rule off;
#  -DryRun reports instead of killing, here and in the orphan loop below.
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
    [switch]$DisableMcpDedup,
    [int]$McpDedupMinAgeMinutes = 10,
    [int]$McpKeepRoots = 1,
    [string]$LogFile = 'C:\Users\User\airflow_migration_project\logs\reap_stuck.log'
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
    'Program Files\\(AMD|Intel|Mozilla|VMware|Google|Microsoft\.Windows)',  # vendor installs
    # start_all-managed daemons (added 2026-12-12 21:45): a dead launcher is
    # NORMAL for these - start_all exits after spawning them, so they always look
    # orphaned. Reaped tonight: firefox_http.py (21:23) and public_bridge.cjs
    # (21:23 + 21:38), each time before the watchdog could notice. Also note the
    # old 'firefox_mcp' pattern never matched the real path C:\firefox-mcp\...
    # (underscore vs hyphen) - hence the explicit variants below.
    'public_bridge', 'firefox[-_]mcp', 'firefox_http',
    'mode_chat_server', 'infinity_api', 'uvicorn api\.server',
    'https_443_proxy', 'ngrok', 'restart_choco', 'code-server',
    # screensys (8097) is start_all/watcher-spawned with a transient launcher,
    # exactly the class above. Measured 2026-12-26: reap_stuck.log held ~20 REAP
    # lines for "python.exe C:\screensys\screensys.py" across 12/25-12/26
    # (05:38, 06:23, 10:23, 15:08, 15:53, 16:38, 17:23, 20:23, ...) -- every
    # "mysterious screensys death" of those two days matches a REAP line to the
    # minute. Its own watcher (tools/screensys_watch.ps1) matches this pattern
    # too, which protects the healer from the same reaper.
    'screensys'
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

# --- MCP duplicate generations: kill superseded stdio server sets -------------
$mcpDupRoots = 0
if (-not $DisableMcpDedup) {
    # Fail-closed allowlist: only these stdio MCP server command lines dedup.
    $McpDedupPatterns = @(
        'auto_runner_server\.py',
        '_mcp\.py',                       # airflow_mcp, dag_mcp, win_*_mcp, vm_mcp, ops_mcp, dot_mcp, notify_mcp, disk_health_mcp, workfind_mcp, workfiles_mcp, firefox_mcp
        'http_bridge\.py',                # duo stdio front (stateless; state lives in duo-http :8193)
        'thiscode[\\/]mcp\.cjs',
        '@playwright[\\/]mcp[\\/]cli\.js'
    )
    $byPid = @{}
    $childrenOf = @{}
    foreach ($p in $procs) {
        $byPid[[int]$p.ProcessId] = $p
        $pp = [int]$p.ParentProcessId
        if (-not $childrenOf.ContainsKey($pp)) { $childrenOf[$pp] = @() }
        $childrenOf[$pp] += $p
    }
    $dedupMinAge = [math]::Max($MinAgeMinutes, $McpDedupMinAgeMinutes)
    $groups = @($procs | Where-Object { ($_.Name -in 'python.exe', 'node.exe') -and $_.CommandLine } |
        Group-Object { $_.CommandLine.Trim() })
    foreach ($g in $groups) {
        $sig = $g.Name
        $matched = $false
        foreach ($pat in $McpDedupPatterns) { if ($sig -match $pat) { $matched = $true; break } }
        if (-not $matched) { continue }

        # A root is a process whose parent is absent or has a different command
        # line. The .venv python shim child shares its parent's command line,
        # so only the launcher counts as a generation.
        $roots = @($g.Group | Where-Object {
            $par = $byPid[[int]$_.ParentProcessId]
            (-not $par) -or ($par.CommandLine -ne $_.CommandLine)
        })
        if ($roots.Count -le $McpKeepRoots) { continue }

        $sorted = @($roots | Sort-Object CreationDate)
        $keepIds = @($sorted | Select-Object -Last $McpKeepRoots | ForEach-Object { [int]$_.ProcessId })
        $newestId = $keepIds[-1]

        foreach ($root in ($sorted | Where-Object { $keepIds -notcontains [int]$_.ProcessId })) {
            $rootId = [int]$root.ProcessId
            $ageMin = ($now - $root.CreationDate).TotalMinutes
            if ($ageMin -lt $dedupMinAge) {
                $kept += "MCP root PID $rootId age $([math]::Round($ageMin,1))m -- below dedup min age, left alone"
                continue
            }
            # Spawner must be dead/recycled, or the watchdog/start_all service
            # spawner. A LIVE opencode parent means a session is bound to this
            # exact generation over stdio: measured 2026-12-13 by killing every
            # disk-health root - the server vanished from the catalog at once
            # with no on-demand respawn, and sessions bound to surviving roots
            # kept working while sessions bound to a killed root would not.
            # So opencode-parented roots are NEVER deduped here; they are only
            # reaped once their serve parent is gone (previous bullet). An
            # unknown live spawner is likewise skipped.
            $par = $byPid[[int]$root.ParentProcessId]
            $spawnerOk = $false
            if (-not $par) { $spawnerOk = $true }
            elseif ($par.CreationDate -and $par.CreationDate -gt $root.CreationDate) { $spawnerOk = $true }  # recycled PID
            elseif ($par.CommandLine -match 'watch_services|start_all') { $spawnerOk = $true }
            if (-not $spawnerOk) {
                $kept += "MCP root PID $rootId parent $($par.ProcessId) $($par.Name) not a known spawner -- left alone"
                continue
            }
            $conns = @(Get-NetTCPConnection -State Established -ErrorAction SilentlyContinue |
                Where-Object { $_.OwningProcess -eq $rootId }).Count
            if ($conns -gt 0) {
                $kept += "MCP root PID $rootId has $conns established connection(s) -- left alone"
                continue
            }
            # Descendants (venv shim child, any helpers), deepest first.
            $desc = @()
            $queue = @($childrenOf[$rootId])
            while ($queue.Count -gt 0) {
                $cur = $queue[0]
                if ($queue.Count -gt 1) { $queue = @($queue[1..($queue.Count - 1)]) } else { $queue = @() }
                $desc += $cur
                if ($childrenOf.ContainsKey([int]$cur.ProcessId)) { $queue += @($childrenOf[[int]$cur.ProcessId]) }
            }
            $treeIds = @($desc | ForEach-Object { [int]$_.ProcessId }) + $rootId
            $mb = 0
            foreach ($tid in $treeIds) {
                $lp = Get-Process -Id $tid -ErrorAction SilentlyContinue
                if ($lp) { $mb += [math]::Round($lp.WS / 1MB, 0) }
            }
            $cl = ($sig -replace '\s+', ' ')
            if ($cl.Length -gt 90) { $cl = $cl.Substring(0, 90) }
            if ($DryRun) {
                Say ("  would reap MCP dup root PID {0,-7} age {1,5:N0}m {2,4}MB (kept newest PID {3})  {4}" -f $rootId, $ageMin, $mb, $newestId, $cl)
                continue
            }
            Say ("  reaping MCP dup root PID {0,-7} age {1,5:N0}m {2,4}MB (kept newest PID {3})  {4}" -f $rootId, $ageMin, $mb, $newestId, $cl)
            foreach ($tid in $treeIds) {
                try { Stop-Process -Id $tid -Force -ErrorAction Stop } catch { }
            }
            # Termination is async and a venv-shim child can outlive its root by
            # seconds (measured 2026-12-13: 3 children still alive 30s after
            # their root died, then gone). Give them a moment, then kill again.
            Start-Sleep -Seconds 2
            foreach ($tid in $treeIds) {
                if (Get-Process -Id $tid -ErrorAction SilentlyContinue) {
                    try { Stop-Process -Id $tid -Force -ErrorAction Stop } catch { }
                }
            }
            $killed = 0
            foreach ($tid in $treeIds) {
                if (-not (Get-Process -Id $tid -ErrorAction SilentlyContinue)) { $killed++ }
            }
            if ($killed -gt 0) {
                $mcpDupRoots++
                $reaped += $killed
                $reapedMB += $mb
                Write-Log ("REAP-MCP-DUP root={0} tree={1} killed={2} age={3:N0}m mb={4} kept={5} cmd={6}" -f $rootId, ($treeIds -join ','), $killed, $ageMin, $mb, $newestId, $cl)
            } else {
                $kept += "MCP root PID $rootId could not be killed -- left alone"
                Write-Log ("REAP-MCP-DUP-FAIL root={0} cmd={1}" -f $rootId, $cl)
            }
        }
    }
}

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

    # Rule 5: a process that owns a LISTENING socket is serving its purpose
    # however orphaned it looks (added 2026-12-26: the established-only check
    # below let through a healthy screensys -- it listens on 8097 but browser
    # polls come and go, so at reap time it had 0 established connections).
    # Matches the rule reap_orphans in auto_supervisor_dag.py documents:
    # "only those with NO listening socket at all".
    $listens = @(Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
        Where-Object { $_.OwningProcess -eq $pid_ }).Count
    if ($listens -gt 0) {
        $kept += "PID $pid_  $name  owns $listens listening socket(s) -- left alone"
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

# --- working-set trim: "use RAM only when needed" ----------------------------
#  Added 2026-12-12 after the localhost/localhost:80 outage. The box runs 15.77 GB
#  against 27.7 GB of committed memory, so idle pages sit resident while services
#  that DO have work get paged to 0-1 MB and time out. EmptyWorkingSet pushes an
#  idle process's pages back to the standby list; the memory comes back the moment
#  that process is touched again. Nothing is killed, nothing is lost, and a trim
#  measured 1,663 MB of working set reclaimed with 0 processes dying.
#
#  The exclusion list is the point. Everything that must answer a request in
#  milliseconds is skipped, because trimming it would only buy back a few MB and
#  cost a page-in on the next request -- which is the opposite of the goal.
$TrimExclude = @(
    'node', 'pwsh', 'powershell', 'conhost',        # portal, watchdog, reaper, all services
    'python', 'uv',                                 # duo-http, infinity-api, wtagent, MCP servers
    'opencode', 'opencode-pty',                     # gateway + TUI sessions
    'svchost', 'MsMpEng', 'System', 'Registry',
    'Memory Compression', 'Secure System', 'Idle',
    'vmmemWSL',                                     # WSL: trimming it just moves the thrash inside WSL
    'vmware-vmx'                                    # guests are actively computing
)
$TrimMinPrivateMB = 150

$trimCount = 0
$trimMB = 0
if (-not $DryRun) {
    try {
        Add-Type -TypeDefinition @"
using System;
using System.Runtime.InteropServices;
public class WsTrim {
  [DllImport("psapi.dll")] public static extern bool EmptyWorkingSet(IntPtr h);
  [DllImport("kernel32.dll")] public static extern IntPtr OpenProcess(int a, bool i, int p);
  [DllImport("kernel32.dll")] public static extern bool CloseHandle(IntPtr h);
}
"@ -ErrorAction SilentlyContinue

        if ([type]::GetType('WsTrim')) {
            $candidates = Get-Process -ErrorAction SilentlyContinue |
                Where-Object { $_.PrivateMemorySize64 -gt ($TrimMinPrivateMB * 1MB) -and
                               ($TrimExclude -notcontains $_.ProcessName) } |
                Sort-Object PrivateMemorySize64 -Descending | Select-Object -First 30
            foreach ($proc in $candidates) {
                $h = [WsTrim]::OpenProcess(0x1F0FFF, $false, $proc.Id)
                if ($h -eq [IntPtr]::Zero) { continue }
                $ws0 = $proc.WS
                if ([WsTrim]::EmptyWorkingSet($h)) {
                    $proc.Refresh()
                    $gain = $ws0 - $proc.WS
                    if ($gain -gt 0) { $trimCount++; $trimMB += $gain }
                }
                [WsTrim]::CloseHandle($h) | Out-Null
            }
            if ($trimCount -gt 0) {
                Say ("  trimmed {0} process(es), working set returned {1}MB" -f $trimCount, [math]::Round($trimMB / 1MB))
                Write-Log ("TRIM count={0} ws_freed_mb={1}" -f $trimCount, [math]::Round($trimMB / 1MB))
            }
        }
    } catch {
        Write-Log ("TRIM skipped: " + $_.Exception.Message)
    }
}

$os = Get-CimInstance Win32_OperatingSystem
$freeGB = [math]::Round($os.FreePhysicalMemory / 1MB, 2)
$summary = "orphans=$examined reaped=$reaped freed=${reapedMB}MB mcpdupRoots=$mcpDupRoots trimmed=$trimCount ws=${trimMB}MB freeRAM=${freeGB}GB"
Say "  $summary"
Write-Log ("SUMMARY " + $summary)

foreach ($k in $kept) { Write-Host ("  kept    " + $k) -ForegroundColor DarkGray }

exit 0
