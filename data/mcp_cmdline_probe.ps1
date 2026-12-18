# mcp_cmdline_probe.ps1 — how did the running MCP processes get their paths?
$ErrorActionPreference = 'SilentlyContinue'

Write-Output '=== sample MCP child command lines (3 scripts) ==='
$all = Get-CimInstance Win32_Process -Filter "Name='python.exe'"
$seen = @{}
foreach ($p in $all) {
    $cl = $p.CommandLine
    if (-not $cl) { continue }
    $leaf = Split-Path (($cl -split '\s+')[-1]) -Leaf
    if ($seen.ContainsKey($leaf)) { continue }
    if ($leaf -notmatch '_mcp\.py$') { continue }
    $seen[$leaf] = $true
    "[{0}] pid={1} parent={2}" -f $leaf, $p.ProcessId, $p.ParentProcessId
    '    ' + $cl
    if ($seen.Count -ge 4) { break }
}

Write-Output ''
Write-Output '=== how many mcp pythons point at F: vs C: ==='
$f = 0; $c = 0; $other = 0
foreach ($p in $all) {
    $cl = $p.CommandLine
    if (-not $cl) { continue }
    if ($cl -notmatch '_mcp\.py$') { continue }
    if ($cl -match '^"F:') { $f++ }
    elseif ($cl -match '^"C:') { $c++ }
    else { $other++ }
}
"F:=$f  C:=$c  other=$other"

Write-Output ''
Write-Output '=== env vars visible to the running gateway process (33440) ==='
$g = Get-Process -Id 33440 -ErrorAction SilentlyContinue
if ($g) { 'gateway alive, name=' + $g.ProcessName } else { 'gateway 33440 gone' }

Write-Output ''
Write-Output '=== User-scope registry WT_ values (sample, no secrets) ==='
foreach ($n in @('WT_BOXSTATE','WT_STACK','WT_SKILLS','WT_PY','WT_KB','WT_AIRFLOW','WT_THISCODE')) {
    $v = [Environment]::GetEnvironmentVariable($n, 'User')
    '{0,-14} = {1}' -f $n, $v
}

Write-Output ''
Write-Output '=== opencode_serve_guard.ps1: does it load env.ps1? ==='
$guard = 'F:\Users\User\airflow_migration_project\data\opencode_serve_guard.ps1'
if (Test-Path $guard) {
    Select-String -Path $guard -Pattern 'env\.ps1|opencode-portable|Start-Process|Environment' |
        ForEach-Object { '{0}: {1}' -f $_.LineNumber, $_.Line.Trim() }
} else { 'guard not found' }

# time: real 2026-12-16T04:04:05.989Z  |  warped 2026-12-16T04:04:30.304Z (+00:00:16.099)  |  5.0x  |  saved 16.099s  |  real 00:00:08.049  |  modelled 00:00:24.148  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
