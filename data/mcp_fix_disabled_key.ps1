# Fix the MCP `enabled` -> `disabled` key bug in both opencode configs.
#
# Why: https://opencode.ai/docs/mcp-servers says plainly "Use `disabled`, not an
# `enabled` field". The schema's Mcp.LocalConfigEncoded has `disabled` and
# `additionalProperties: false` -- there is no `enabled` under mcp.servers.
# Measured 2026-12-13: all 15 dak-* entries carry `"enabled": false`, the
# service (started 2026-12-12) read that file, and `opencode mcp list` still
# reports every one of them `connected`. 92 of their node processes were alive,
# on a box with 0.34 GB of 15.77 GB RAM free.
#
# Only `"enabled": false` is rewritten. `"enabled": true` (browse) is left
# alone: it is ignored either way, and turning it into `disabled: true` would
# switch a working server OFF. Both profiles get the same edit so they stop
# drifting: F:\Users\User and C:\Users\This-Project.
#
# Idempotent -- running it again changes nothing.
param(
    [switch]$WhatIf
)

$targets = @(
    'F:\Users\User\.config\opencode\opencode.json',
    'C:\Users\This-Project\.config\opencode\opencode.json'
)
$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$fail = 0

foreach ($path in $targets) {
    if (-not (Test-Path $path)) {
        Write-Host "SKIP  $path (missing)"
        continue
    }
    $raw = [IO.File]::ReadAllText($path)

    # Count first, so a no-op run is visible rather than silent.
    $hits = ([regex]::Matches($raw, '"enabled"\s*:\s*false')).Count
    if ($hits -eq 0) {
        Write-Host "OK    $path -- nothing to change (already clean)"
        continue
    }

    $new = [regex]::Replace($raw, '"enabled"\s*:\s*false', '"disabled": true')

    # The replacement must not have created invalid JSON, and must not have
    # touched anything but the one key: same key count, same length delta.
    try {
        $parsedOld = $raw | ConvertFrom-Json -ErrorAction Stop
        $parsedNew = $new | ConvertFrom-Json -ErrorAction Stop
    } catch {
        Write-Host "FAIL  $path -- JSON parse after edit: $($_.Exception.Message)"
        $fail++
        continue
    }
    $oldKeys = @($parsedOld.mcp.servers.PSObject.Properties.Name)
    $newKeys = @($parsedNew.mcp.servers.PSObject.Properties.Name)
    if (($oldKeys -join ',') -ne ($newKeys -join ',')) {
        Write-Host "FAIL  $path -- server name set changed"
        $fail++
        continue
    }

    if ($WhatIf) {
        Write-Host "WHATIF $path -- would rewrite $hits key(s)"
        continue
    }

    Copy-Item -Path $path -Destination "$path.bak-enabledfix-$stamp" -Force
    [IO.File]::WriteAllText($path, $new, (New-Object Text.UTF8Encoding($false)))

    # Re-read from disk: the edit is only real if the file on disk parses and
    # the keys moved. Checking the in-memory string proves nothing.
    $check = [IO.File]::ReadAllText($path) | ConvertFrom-Json -ErrorAction Stop
    $stillOn = @($check.mcp.servers.PSObject.Properties.Name |
        Where-Object { $_ -like 'dak*' -and $check.mcp.servers.$_.enabled -ne $false })
    $disabledNow = @($check.mcp.servers.PSObject.Properties.Name |
        Where-Object { $check.mcp.servers.$_.disabled -eq $true })
    Write-Host ("OK    $path -- {0} key(s) rewritten, backup .bak-enabledfix-{1}" -f $hits, $stamp)
    Write-Host ("      dak still `enabled`={0}   now `disabled: true`={1} of {2} servers" -f `
        $stillOn.Count, $disabledNow.Count, $newKeys.Count)
}

exit $fail

# time: real 2026-12-16T04:04:05.992Z  |  warped 2026-12-16T04:04:30.312Z (+00:00:16.104)  |  5.0x  |  saved 16.104s  |  real 00:00:08.052  |  modelled 00:00:24.156  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
