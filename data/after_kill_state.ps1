# after_kill_state.ps1 — is the opencode service alive, did MCP respawn?
$ErrorActionPreference = 'SilentlyContinue'

'=== opencode family alive? ==='
Get-CimInstance Win32_Process |
    Where-Object { $_.Name -match '^OpenCode\.exe$|^opencode-cli\.exe$|^opencode\.exe$|^opencode-pty\.exe$' } |
    Sort-Object Name, ProcessId | ForEach-Object {
        '   {0,-16} pid={1,-6} ppid={2,-6} MB={3,-7} start={4}' -f $_.Name, $_.ProcessId, $_.ParentProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $_.CreationDate.ToString('HH:mm:ss')
    }

'=== python _mcp now (all, with parent) ==='
$all = Get-CimInstance Win32_Process
$byPid = @{}
foreach ($p in $all) { $byPid[[int]$p.ProcessId] = $p }
$mcps = $all | Where-Object { $_.CommandLine -match '_mcp\.py' }
'count = ' + @($mcps).Count
$mcps | Group-Object { $_.CreationDate.ToString('HH:mm:ss') } | Sort-Object Name | ForEach-Object {
    $pp = ($_.Group | Select-Object -First 1).ParentProcessId
    '   gen {0}  x{1}  ppid={2} {3}' -f $_.Name, $_.Count, $pp, $(if ($byPid.ContainsKey([int]$pp)) { $byPid[[int]$pp].Name } else { 'GONE' })
}

'=== node mcp children of 27884 now ==='
$all | Where-Object { $_.Name -eq 'node.exe' -and [int]$_.ParentProcessId -eq 27884 } |
    Group-Object { $_.CreationDate.ToString('HH:mm:ss') } | Sort-Object Name | ForEach-Object {
        '   gen {0} x{1}' -f $_.Name, $_.Count
    }

'=== 27884 children by type ==='
$all | Where-Object { [int]$_.ParentProcessId -eq 27884 } |
    Group-Object Name | Sort-Object Count -Descending | ForEach-Object { '   {0,-20} x{1}' -f $_.Name, $_.Count }

'=== browse.exe ==='
$all | Where-Object { $_.Name -eq 'browse.exe' } | ForEach-Object {
    '   pid={0} MB={1} start={2}' -f $_.ProcessId, [math]::Round($_.WorkingSetSize / 1MB, 1), $_.CreationDate.ToString('HH:mm:ss')
}

'=== memory ==='
$m = Get-CimInstance Win32_OperatingSystem
'   freeGB=' + [math]::Round($m.FreePhysicalMemory / 1MB, 2) + '  totalGB=' + [math]::Round($m.TotalVisibleMemorySize / 1MB, 2)

# time: real 2026-12-16T04:04:04.454Z  |  warped 2026-12-16T04:04:25.699Z (+00:00:13.029)  |  5.0x  |  saved 13.029s  |  real 00:00:06.514  |  modelled 00:00:19.543  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
