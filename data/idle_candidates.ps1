# idle_candidates.ps1 — who is idle, who owns whom, and which host is THIS session.
# Read-only.
$ErrorActionPreference = 'SilentlyContinue'

'=== ancestry of this shell (do not kill these) ==='
$chain = @()
$cur = $PID
for ($i = 0; $i -lt 12; $i++) {
    $p = Get-CimInstance Win32_Process -Filter "ProcessId=$cur"
    if (-not $p) { break }
    $chain += ('{0} {1} (ppid={2})' -f $p.ProcessId, $p.Name, $p.ParentProcessId)
    if ($p.Name -match 'explorer|svchost|services') { break }
    $cur = [int]$p.ParentProcessId
}
$chain | ForEach-Object { '   ' + $_ }

'=== opencode family: pid, start, MB, CPUsec, mcpChildren ==='
$all = Get-CimInstance Win32_Process
$oc = $all | Where-Object { $_.Name -match '^OpenCode\.exe$|^opencode-cli\.exe$|^opencode\.exe$' }
$mcpsAll = $all | Where-Object { $_.CommandLine -match '_mcp\.py' }
foreach ($o in ($oc | Sort-Object Name, ProcessId)) {
    $kids = @($mcpsAll | Where-Object { [int]$_.ParentProcessId -eq [int]$o.ProcessId }).Count
    $mb = [math]::Round($o.WorkingSetSize / 1MB, 1)
    $cpu = [math]::Round(($o.KernelModeTime + $o.UserModeTime) / 10000000, 1)
    $st = $o.CreationDate
    '{0,-16} pid={1,-6} start={2} MB={3,-7} CPUsec={4,-8} mcpKids={5}' -f $o.Name, $o.ProcessId, $st, $mb, $cpu, $kids
    if ($o.CommandLine) { '      ' + $o.CommandLine.Substring(0, [math]::Min(160, $o.CommandLine.Length)) }
}

'=== python breakdown ==='
$py = $all | Where-Object { $_.Name -eq 'python.exe' }
'in _mcp.py   : ' + @($py | Where-Object { $_.CommandLine -match '_mcp\.py' }).Count
$other = $py | Where-Object { $_.CommandLine -notmatch '_mcp\.py' }
'in other     : ' + @($other).Count
$other | Select-Object -First 12 | ForEach-Object {
    $cl = ''
    if ($_.CommandLine) { $cl = $_.CommandLine.Substring(0, [math]::Min(120, $_.CommandLine.Length)) }
    '   pid={0} ppid={1} MB={2} :: {3}' -f $_.ProcessId, $_.ParentProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $cl
}

'=== conhost: parent gone? ==='
$byPid = @{}
foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }
$ch = $all | Where-Object { $_.Name -eq 'conhost.exe' }
$dead = @($ch | Where-Object { -not $byPid.ContainsKey([int]$_.ParentProcessId) })
'total conhost = ' + @($ch).Count + '   orphan (parent gone) = ' + $dead.Count + '   MB = ' + [math]::Round(($dead | Measure-Object WorkingSetSize -Sum).Sum / 1MB, 0)
$dead | Select-Object -First 10 | ForEach-Object { '   pid={0} ppidGone={1} MB={2}' -f $_.ProcessId, $_.ParentProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1) }

'=== node.exe: which listen on ports ==='
$ports = @(80, 8022, 8788, 4096, 4097, 4098, 4099, 5000, 8091, 8088, 8081, 4196)
$listenPids = @{}
foreach ($p in $ports) {
    $l = Get-NetTCPConnection -State Listen -LocalPort $p -ErrorAction SilentlyContinue | Select-Object -First 1
    if ($l) { $listenPids[[int]$l.OwningProcess] = $p }
}
$nodes = $all | Where-Object { $_.Name -eq 'node.exe' }
'node total = ' + @($nodes).Count
foreach ($n in ($nodes | Sort-Object WorkingSetSize -Descending)) {
    $role = 'ORPHAN-CANDIDATE'
    if ($listenPids.ContainsKey([int]$n.ProcessId)) { $role = 'LISTEN :' + $listenPids[[int]$n.ProcessId] }
    elseif ($byPid.ContainsKey([int]$n.ParentProcessId)) { $role = 'child of ' + $byPid[[int]$n.ParentProcessId].Name }
    $cl = ''
    if ($n.CommandLine) { $cl = $n.CommandLine.Substring(0, [math]::Min(110, $n.CommandLine.Length)) }
    '   pid={0,-6} ppid={1,-6} MB={2,-7} {3,-22} {4}' -f $n.ProcessId, $n.ParentProcessId, [math]::Round($n.WorkingSetSize / 1MB, 1), $role, $cl
}

'=== CPU sample 1 ==='
$s1 = @{}
foreach ($p in $all) { $s1[[int]$p.ProcessId] = ($p.KernelModeTime + $p.UserModeTime) }
Start-Sleep -Seconds 6
'=== CPU sample 2 (delta > 0 = actually doing something) ==='
$busy = 0; $idle = 0
foreach ($p in (Get-CimInstance Win32_Process)) {
    $id = [int]$p.ProcessId
    if ($s1.ContainsKey($id)) {
        $d = ($p.KernelModeTime + $p.UserModeTime) - $s1[$id]
        if ($d -gt 0) { $busy++ } else { $idle++ }
    }
}
'busy = ' + $busy + '   idle(0 cpu delta) = ' + $idle

# time: real 2026-12-16T04:04:05.946Z  |  warped 2026-12-16T04:04:30.174Z (+00:00:16.013)  |  5.0x  |  saved 16.013s  |  real 00:00:08.006  |  modelled 00:00:24.019  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
