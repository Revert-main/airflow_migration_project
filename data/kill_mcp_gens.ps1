# kill_mcp_gens.ps1 — kill leaked MCP generations under opencode-cli 27884.
# Kills the exact start-time buckets given (default: the two oldest), both the
# python wrapper+worker pair and the node MCP children of the same bucket.
# Never touches pid 27884 (this session's service) or 09:03:42 (newest).
param(
    [string[]] $Buckets = @('07:19:42', '08:21:44')
)

$ErrorActionPreference = 'Continue'

$all = Get-CimInstance Win32_Process
$byPid = @{}
foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }

# --- python wrappers in the target buckets ---
$wrappers = $all | Where-Object {
    [int]$_.ParentProcessId -eq 27884 -and
    $_.CommandLine -match '_mcp\.py' -and
    ($Buckets -contains $_.CreationDate.ToString('HH:mm:ss'))
}
'wrappers to kill: ' + @($wrappers).Count

# --- their worker children ---
$kill = [System.Collections.Generic.HashSet[int]]::new()
foreach ($w in $wrappers) { [void]$kill.Add([int]$w.ProcessId) }
foreach ($p in $all) {
    if ($kill.Contains([int]$p.ParentProcessId)) { [void]$kill.Add([int]$p.ProcessId) }
}

# --- node MCP children of 27884 in the same buckets ---
$nodes = $all | Where-Object {
    $_.Name -eq 'node.exe' -and
    [int]$_.ParentProcessId -eq 27884 -and
    ($Buckets -contains $_.CreationDate.ToString('HH:mm:ss'))
}
foreach ($n in $nodes) { [void]$kill.Add([int]$n.ProcessId) }
'node mcp to kill: ' + @($nodes).Count

# --- browse.exe same buckets (leaked copies; newest kept) ---
$browse = $all | Where-Object {
    $_.Name -eq 'browse.exe' -and
    ($Buckets -contains $_.CreationDate.ToString('HH:mm:ss'))
}
foreach ($b in $browse) { [void]$kill.Add([int]$b.ProcessId) }
'browse to kill: ' + @($browse).Count

$mb = 0
foreach ($id in $kill) {
    if ($byPid.ContainsKey($id)) { $mb += $byPid[$id].WorkingSetSize }
}
'total kill set: ' + $kill.Count + ' procs, ~' + [math]::Round($mb / 1MB, 0) + ' MB'

# --- kill workers first, then wrappers ---
$list = $kill | ForEach-Object { $_ }
$order = $list | Sort-Object { -not ($byPid[$_].Name -eq 'python.exe' -and $byPid[$_].ParentProcessId -ne 27884) }
$ok = 0; $miss = 0
foreach ($id in $list) {
    if (Stop-Process -Id $id -Force -ErrorAction SilentlyContinue) { $ok++ } else { $miss++ }
}
'killed: ' + $ok + '  not-found: ' + $miss

Start-Sleep -Seconds 3

# --- reap conhosts whose parent is gone ---
$after = Get-CimInstance Win32_Process
$afterPid = @{}
foreach ($p in $after) { $afterPid[[int]$p.ProcessId] = $p }
$orphCh = $after | Where-Object { $_.Name -eq 'conhost.exe' -and -not $afterPid.ContainsKey([int]$_.ParentProcessId) }
$chMb = 0
foreach ($c in $orphCh) { $chMb += $c.WorkingSetSize; Stop-Process -Id $c.ProcessId -Force -ErrorAction SilentlyContinue }
'orphan conhosts reaped: ' + @($orphCh).Count + ' (~' + [math]::Round($chMb / 1MB, 0) + ' MB)'

Start-Sleep -Seconds 2

# --- what remains ---
$rem = Get-CimInstance Win32_Process
$remPy = @($rem | Where-Object { $_.CommandLine -match '_mcp\.py' -and [int]$_.ParentProcessId -eq 27884 })
'remaining python mcp wrappers: ' + $remPy.Count
$remPy | Group-Object { $_.CreationDate.ToString('HH:mm:ss') } | Sort-Object Name | ForEach-Object {
    '   gen ' + $_.Name + ' x' + $_.Count
}
$remNode = @($rem | Where-Object { $_.Name -eq 'node.exe' -and [int]$_.ParentProcessId -eq 27884 })
'remaining node mcp: ' + $remNode.Count

$m = Get-CimInstance Win32_OperatingSystem
'freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2) + '  totalGB=' + [math]::Round($m.TotalVisibleMemorySize / 1MB, 2)

# time: real 2026-12-16T04:04:05.965Z  |  warped 2026-12-16T04:04:30.233Z (+00:00:16.052)  |  5.0x  |  saved 16.052s  |  real 00:00:08.026  |  modelled 00:00:24.077  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
