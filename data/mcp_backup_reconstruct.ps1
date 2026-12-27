# Reconstruct the pre-edit backup of the F: opencode config.
#
# The fix script's Copy-Item was denied on F:\Users\User\.config\opencode\, so
# the file was rewritten with no backup next to it -- measured 2026-12-13. The
# only change that rewrite made was `"enabled": false` -> `"disabled": true` on
# the 15 dak-* entries, so reversing exactly that string reproduces the original
# bytes. Written into the project data dir, which is known-writable, instead of
# the config dir that refused a new file.
param([switch]$Apply)

$src = 'F:\Users\User\.config\opencode\opencode.json'
$dst = 'C:\Users\User\airflow_migration_project\data\opencode.json.pre-enabledfix.bak'

$raw = [IO.File]::ReadAllText($src)
$rev = [regex]::Replace($raw, '"disabled"\s*:\s*true', '"enabled": false')

# The reverse must produce JSON that parses and has the same server names.
$a = $raw | ConvertFrom-Json -ErrorAction Stop
$b = $rev | ConvertFrom-Json -ErrorAction Stop
$ka = @($a.mcp.servers.PSObject.Properties.Name) -join ','
$kb = @($b.mcp.servers.PSObject.Properties.Name) -join ','
if ($ka -ne $kb) { Write-Host "FAIL server names differ"; exit 1 }

$on = @($b.mcp.servers.PSObject.Properties.Name |
    Where-Object { $_ -like 'dak*' -and $b.mcp.servers.$_.enabled -eq $false })
Write-Host ("reversed: {0} bytes, {1} dak entries back to enabled:false" -f $rev.Length, $on.Count)

if (-not $Apply) { Write-Host "WhatIf -- pass -Apply to write $dst"; exit 0 }

[IO.File]::WriteAllText($dst, $rev, (New-Object Text.UTF8Encoding($false)))
$back = [IO.File]::ReadAllText($dst) | ConvertFrom-Json -ErrorAction Stop
$on2 = @($back.mcp.servers.PSObject.Properties.Name |
    Where-Object { $_ -like 'dak*' -and $back.mcp.servers.$_.enabled -eq $false })
Write-Host ("WROTE {0}  ({1} B)  verified {2} dak entries enabled:false" -f $dst, (Get-Item $dst).Length, $on2.Count)

# time: real 2026-12-26T13:03:20.286Z  |  warped 2026-12-26T13:03:21.140Z (+00:00:00.675)  |  5.0x  |  saved 0.675s  |  real 00:00:00.338  |  modelled 00:00:01.013  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
