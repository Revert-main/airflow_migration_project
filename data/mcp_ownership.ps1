# mcp_ownership.ps1 — who owns each MCP child, and is opencode.exe 12012 a stray?
# Read-only.
$ErrorActionPreference = 'SilentlyContinue'

$all = Get-CimInstance Win32_Process
$byPid = @{}
foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }

'=== opencode.exe 12012 chain ==='
$cur = 12012
for ($i = 0; $i -lt 8; $i++) {
    $p = $byPid[$cur]
    if (-not $p) { '   (gone)'; break }
    $cl = ''
    if ($p.CommandLine) { $cl = $p.CommandLine.Substring(0, [math]::Min(110, $p.CommandLine.Length)) }
    '   pid={0} ppid={1} {2} MB={3} :: {4}' -f $p.ProcessId, $p.ParentProcessId, $p.Name, [math]::Round($p.WorkingSetSize / 1MB, 1), $cl
    if ($p.Name -match 'explorer|svchost|services') { break }
    $cur = [int]$p.ParentProcessId
}
'   listening ports of 12012:'
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |
    Where-Object { [int]$_.OwningProcess -eq 12012 } |
    ForEach-Object { '      :' + $_.LocalPort }

'=== sessions: children of opencode-cli 27884 by type ==='
$kids = $all | Where-Object { [int]$_.ParentProcessId -eq 27884 }
$kids | Group-Object Name | ForEach-Object { '   {0,-24} x{1}' -f $_.Name, $_.Count }
'opencode-pty detail:'
$kids | Where-Object { $_.Name -match 'pty' } | ForEach-Object {
    $cl = ''
    if ($_.CommandLine) { $cl = $_.CommandLine.Substring(0, [math]::Min(140, $_.CommandLine.Length)) }
    '   pid={0} MB={1} :: {2}' -f $_.ProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $cl
}

'=== python _mcp.py: owner chain (root session) ==='
$mcps = $all | Where-Object { $_.CommandLine -match '_mcp\.py' }
$rows = foreach ($m in $mcps) {
    $script = if ($m.CommandLine -match '([A-Za-z0-9_]+_mcp\.py)') { $Matches[1] } else { '?' }
    # walk up to the first opencode-family or explorer process
    $root = ''; $cur = [int]$m.ParentProcessId
    for ($i = 0; $i -lt 6; $i++) {
        $p = $byPid[$cur]
        if (-not $p) { $root = 'DEAD:' + $cur; break }
        if ($p.Name -match 'opencode|OpenCode|explorer') { $root = $p.Name + ':' + $p.ProcessId; break }
        $cur = [int]$p.ParentProcessId
    }
    [pscustomobject]@{
        Script = $script
        Pid    = [int]$m.ProcessId
        Ppid   = [int]$m.ParentProcessId
        Root   = $root
        MB     = [math]::Round($m.WorkingSetSize / 1MB, 1)
        Start  = $m.CreationDate
    }
}
'by root:'
$rows | Group-Object Root | ForEach-Object { '   {0,-24} x{1}' -f $_.Name, $_.Count }
''
'per script, grouped by root (start times):'
$rows | Group-Object Script | Sort-Object Name | ForEach-Object {
    $g = $_.Group | Sort-Object Start
    $parts = $g | ForEach-Object { '{0}@{1}' -f $_.Pid, $_.Start.ToString('HH:mm:ss') }
    '   {0,-24} x{1}  [{2}]' -f $_.Name, $g.Count, ($parts -join '  ')
}
''
'total MB in _mcp.py = ' + [math]::Round(($rows | Measure-Object MB -Sum).Sum, 0)

'=== parents of the python _mcp (direct) ==='
$rows | Group-Object Ppid | ForEach-Object {
    $pn = 'GONE'
    if ($byPid.ContainsKey([int]$_.Name)) { $pn = $byPid[[int]$_.Name].Name }
    '   ppid={0,-7} {1,-16} x{2}' -f $_.Name, $pn, $_.Count
}

# time: real 2026-12-16T04:04:05.995Z  |  warped 2026-12-16T04:04:30.320Z (+00:00:16.109)  |  5.0x  |  saved 16.109s  |  real 00:00:08.055  |  modelled 00:00:24.164  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
