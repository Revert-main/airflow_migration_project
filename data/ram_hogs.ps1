# ram_hogs.ps1 — rank RAM consumers and flag which are idle/orphaned.
# Read-only: measures, decides nothing, kills nothing.
$ErrorActionPreference = 'SilentlyContinue'

'=== top 20 by working set (MB) ==='
$all = Get-CimInstance Win32_Process |
    Select-Object ProcessId, ParentProcessId, Name,
        @{n = 'MB'; e = { [math]::Round($_.WorkingSetSize / 1MB, 1) } },
        @{n = 'CPUsec'; e = { if ($_.KernelModeTime -or $_.UserModeTime) { [math]::Round(($_.KernelModeTime + $_.UserModeTime) / 10000000, 1) } else { 0 } } },
        @{n = 'CL'; e = { if ($_.CommandLine) { $_.CommandLine.Substring(0, [math]::Min(150, $_.CommandLine.Length)) } else { '' } } }
$all | Sort-Object MB -Descending | Select-Object -First 20 |
    Format-Table ProcessId, ParentProcessId, Name, MB, CPUsec -AutoSize |
    Out-String -Width 160

'=== aggregate by name (MB) ==='
$all | Group-Object Name |
    ForEach-Object { [pscustomobject]@{ Name = $_.Name; Count = $_.Count; MB = [math]::Round(($_.Group | Measure-Object MB -Sum).Sum, 0) } } |
    Sort-Object MB -Descending | Select-Object -First 15 |
    Format-Table -AutoSize | Out-String -Width 120

'=== python _mcp.py processes: parent alive? ==='
$byPid = @{}
foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }

$mcps = $all | Where-Object { $_.CL -match '_mcp\.py' }
'count = ' + @($mcps).Count
$orph = 0; $dupGroups = @{}
foreach ($m in $mcps) {
    $ppid = [int]$m.ParentProcessId
    $parentAlive = $byPid.ContainsKey($ppid)
    $parentName = if ($parentAlive) { $byPid[$ppid].Name } else { 'GONE' }
    if (-not $parentAlive) { $orph++ }
    $script = if ($m.CL -match '([A-Za-z0-9_]+_mcp\.py)') { $Matches[1] } else { '?' }
    if (-not $dupGroups.ContainsKey($script)) { $dupGroups[$script] = 0 }
    $dupGroups[$script]++
}
'orphans (parent gone) = ' + $orph
'duplicates per script:'
$dupGroups.GetEnumerator() | Sort-Object Value -Descending | ForEach-Object { '   {0,-24} x{1}' -f $_.Key, $_.Value }

'=== per-orphan detail (parent gone only) ==='
$mcps | Where-Object { -not $byPid.ContainsKey([int]$_.ParentProcessId) } |
    Sort-Object MB -Descending |
    Format-Table ProcessId, MB, CPUsec, @{n = 'script'; e = { if ($_.CL -match '([A-Za-z0-9_]+_mcp\.py)') { $Matches[1] } else { '?' } } } -AutoSize |
    Out-String -Width 140

'=== memory summary ==='
$m = Get-CimInstance Win32_OperatingSystem
'freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2) + '  totalGB=' + [math]::Round($m.TotalVisibleMemorySize / 1MB, 2)

# time: real 2026-12-16T04:04:06.082Z  |  warped 2026-12-16T04:04:30.582Z (+00:00:16.284)  |  5.0x  |  saved 16.284s  |  real 00:00:08.142  |  modelled 00:00:24.426  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
