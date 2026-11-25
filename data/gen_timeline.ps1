# gen_timeline.ps1 — start times of node/browse MCP children + window state of strays.
# Read-only.
$ErrorActionPreference = 'SilentlyContinue'

$all = Get-CimInstance Win32_Process

'=== node.exe children of 27884 (start times, MB) ==='
$nodes = $all | Where-Object { $_.Name -eq 'node.exe' -and [int]$_.ParentProcessId -eq 27884 }
$nodes | Sort-Object CreationDate | ForEach-Object {
    $short = ''
    if ($_.CommandLine -match '([A-Za-z0-9_.-]+\.(?:cjs|js))') { $short = $Matches[1] }
    elseif ($_.CommandLine -match 'mcp[\\/]bin[\\/]mcp_proxy_bundle') { $short = 'mcp_proxy_bundle.cjs' }
    '   {0}  pid={1,-6} MB={2,-7} {3}' -f $_.CreationDate.ToString('MM-dd HH:mm:ss'), $_.ProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $short
}

'=== browse.exe children of 27884 ==='
$all | Where-Object { $_.Name -eq 'browse.exe' } | Sort-Object CreationDate | ForEach-Object {
    $cl = ''
    if ($_.CommandLine) { $cl = $_.CommandLine.Substring(0, [math]::Min(120, $_.CommandLine.Length)) }
    '   {0}  pid={1,-6} MB={2,-7} {3}' -f $_.CreationDate.ToString('MM-dd HH:mm:ss'), $_.ProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $cl
}

'=== opencode.exe 12012 window ==='
$p = Get-Process -Id 12012 -ErrorAction SilentlyContinue
if ($p) {
    '   MainWindowTitle = [' + $p.MainWindowTitle + ']'
    '   Responding      = ' + $p.Responding
    '   MainWindowHandle= ' + $p.MainWindowHandle
} else { '   gone' }

'=== pwsh 39204 window (parent of 12012) ==='
$q = Get-Process -Id 39204 -ErrorAction SilentlyContinue
if ($q) { '   MainWindowTitle = [' + $q.MainWindowTitle + ']  Responding=' + $q.Responding } else { '   gone' }

'=== firefox: any window? ==='
$ff = Get-Process firefox -ErrorAction SilentlyContinue
'   count=' + @($ff).Count + '  withWindow=' + @($ff | Where-Object { $_.MainWindowHandle -ne 0 }).Count + '  totalMB=' + [math]::Round(($ff | Measure-Object WorkingSet64 -Sum).Sum / 1MB, 0)

'=== python _mcp generation buckets ==='
$mcps = $all | Where-Object { $_.CommandLine -match '_mcp\.py' -and [int]$_.ParentProcessId -eq 27884 }
$mcps | Group-Object { $_.CreationDate.ToString('HH:mm:ss') } | Sort-Object Name | ForEach-Object {
    '   {0}  wrappers={1}' -f $_.Name, $_.Count
}

'=== memory now ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2)

# time: real 2026-11-25T08:34:05.507Z  |  warped 2026-11-25T08:34:49.306Z (+00:00:02.518)  |  5.0x  |  saved 2.518s  |  real 00:00:01.259  |  modelled 00:00:03.777  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
