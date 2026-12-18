# Undo the one unintended side effect of mcp_fix_disabled_key.ps1.
#
# Measured 2026-12-13: that script rewrote EVERY "enabled": false, and in the
# C:\Users\This-Project profile that included `browse` (15 dak-* + browse = 16
# hits, vs 15 in F:\Users\User). Before the rewrite `browse` carried
# "enabled": false, but that key is ignored by opencode -- `opencode mcp list`
# showed `browse connected` and its 92 node children were alive, i.e. the
# server was RUNNING. Rewriting it to "disabled": true therefore switched a
# working server OFF. This script puts browse back to an explicit enabled
# state so the observed behaviour (browse usable) is preserved.
#
# Scope is deliberately narrow: only the `browse` entry, only in the C: profile,
# only the one line. dak-* stay disabled -- that fix was correct and is kept.
# Idempotent: a second run finds disabled:false already and changes nothing.
param([switch]$WhatIf)

$path = 'C:\Users\This-Project\.config\opencode\opencode.json'
$raw = [IO.File]::ReadAllText($path)

# Locate the browse object and the disabled line inside it. The line is
# indented with 4 tabs (measured char codes 9,9,9,9) which distinguishes it
# from the surrounding entries that use 3 tabs + 2 spaces.
$browseIdx = $raw.IndexOf('"browse"')
if ($browseIdx -lt 0) {
    Write-Host 'FAIL  browse entry not found'
    exit 1
}
$endIdx = $raw.IndexOf('"disabled"', $browseIdx)
if ($endIdx -lt 0 -or ($endIdx - $browseIdx) -gt 400) {
    Write-Host 'FAIL  no disabled key inside the browse entry (already fixed?)'
    exit 1
}

# The line to remove: newline + 4 tabs + "disabled": true,
$lineStart = $raw.LastIndexOf("`n", $endIdx)
$lineEnd = $raw.IndexOf(',', $endIdx) + 1
$line = $raw.Substring($lineStart, $lineEnd - $lineStart)

if ($line -notmatch "`t`t`t`t`"disabled`": true,") {
    Write-Host "FAIL  unexpected line shape: $($line -replace "`t",'<TAB>')"
    exit 1
}

$new = $raw.Remove($lineStart, $lineEnd - $lineStart)

# The result must parse, must keep every server name, and must leave browse
# with no `disabled` key at all (absent == enabled, which is what browse was
# doing before the regression).
try {
    $parsedOld = $raw | ConvertFrom-Json -ErrorAction Stop
    $parsedNew = $new | ConvertFrom-Json -ErrorAction Stop
} catch {
    Write-Host "FAIL  JSON parse after edit: $($_.Exception.Message)"
    exit 1
}
$oldNames = @($parsedOld.mcp.servers.PSObject.Properties.Name) -join ','
$newNames = @($parsedNew.mcp.servers.PSObject.Properties.Name) -join ','
if ($oldNames -ne $newNames) { Write-Host 'FAIL  server name set changed'; exit 1 }
if ($null -ne $parsedNew.mcp.servers.browse.disabled) {
    Write-Host 'FAIL  browse still has a disabled key'
    exit 1
}

$dakOld = @($parsedOld.mcp.servers.PSObject.Properties.Name |
    Where-Object { $parsedOld.mcp.servers.$_.disabled -eq $true }).Count
$dakNew = @($parsedNew.mcp.servers.PSObject.Properties.Name |
    Where-Object { $parsedNew.mcp.servers.$_.disabled -eq $true }).Count

if ($WhatIf) {
    Write-Host ("WHATIF would drop 1 line from browse; disabled count {0} -> {1}" -f $dakOld, $dakNew)
    exit 0
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = 'F:\Users\User\airflow_migration_project\data\opencode.json.c-profile.browsefix.bak'
[IO.File]::WriteAllText($backup, $raw, (New-Object Text.UTF8Encoding($false)))
[IO.File]::WriteAllText($path, $new, (New-Object Text.UTF8Encoding($false)))

# Re-read from disk: the edit is only real if the file on disk parses and the
# disabled count moved by exactly one.
$check = [IO.File]::ReadAllText($path) | ConvertFrom-Json -ErrorAction Stop
$checkNames = @($check.mcp.servers.PSObject.Properties.Name) -join ','
$checkDisabled = @($check.mcp.servers.PSObject.Properties.Name |
    Where-Object { $check.mcp.servers.$_.disabled -eq $true }).Count
$browseStill = $null -ne $check.mcp.servers.browse.disabled

if ($checkNames -ne $oldNames -or $checkDisabled -ne ($dakOld - 1) -or $browseStill) {
    Write-Host 'FAIL  post-write verification mismatch'
    exit 1
}

Write-Host ("OK    browse re-enabled in C: profile; disabled count {0} -> {1}; backup {2}" -f `
    $dakOld, $checkDisabled, $backup)
exit 0

# time: real 2026-12-16T04:04:05.990Z  |  warped 2026-12-16T04:04:30.308Z (+00:00:16.102)  |  5.0x  |  saved 16.102s  |  real 00:00:08.050  |  modelled 00:00:24.152  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
