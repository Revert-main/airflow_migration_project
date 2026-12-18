# orphan_mcp_scan.ps1 — classify python MCP processes: live children vs orphans.
$ErrorActionPreference = 'SilentlyContinue'

$all = Get-CimInstance Win32_Process -Filter "Name='python.exe'"
$rows = foreach ($p in $all) {
    $cl = $p.CommandLine
    if (-not $cl) { continue }
    $script = ($cl -split '\s+')[-1]
    $leaf = Split-Path $script -Leaf
    if ($leaf -notmatch '_mcp\.py$') { continue }
    $parent = $p.ParentProcessId
    $pp = Get-CimInstance Win32_Process -Filter "ProcessId=$parent"
    $ppName = if ($pp) { $pp.Name } else { '<gone>' }
    [pscustomobject]@{
        Pid    = $p.ProcessId
        Parent = $parent
        PName  = $ppName
        Leaf   = $leaf
        Start  = $p.CreationDate
    }
}

Write-Output ('total mcp python processes: ' + $rows.Count)
Write-Output ''
Write-Output '=== by script ==='
$rows | Group-Object Leaf | Sort-Object Count -Descending |
    Select-Object Count, Name | Format-Table -AutoSize | Out-String -Width 120

Write-Output '=== by parent process name ==='
$rows | Group-Object PName | Sort-Object Count -Descending |
    Select-Object Count, Name | Format-Table -AutoSize | Out-String -Width 120

Write-Output '=== parent PIDs with counts (top 15) ==='
$rows | Group-Object Parent | Sort-Object Count -Descending | Select-Object -First 15 Count, Name |
    Format-Table -AutoSize | Out-String -Width 120

Write-Output '=== oldest 10 ==='
$rows | Sort-Object Start | Select-Object -First 10 Pid, Parent, PName, Leaf, Start |
    Format-Table -AutoSize | Out-String -Width 160

Write-Output '=== total WS of mcp pythons (MB) ==='
$ws = 0
foreach ($r in $rows) {
    $proc = Get-Process -Id $r.Pid -ErrorAction SilentlyContinue
    if ($proc) { $ws += $proc.WS }
}
[math]::Round($ws / 1MB, 0)

Write-Output '=== opencode-related processes ==='
Get-CimInstance Win32_Process | Where-Object { $_.Name -match 'opencode' } |
    Select-Object ProcessId, Name, CreationDate |
    Format-Table -AutoSize | Out-String -Width 140

# time: real 2026-12-16T04:04:06.017Z  |  warped 2026-12-16T04:04:30.389Z (+00:00:16.156)  |  5.0x  |  saved 16.156s  |  real 00:00:08.077  |  modelled 00:00:24.233  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
