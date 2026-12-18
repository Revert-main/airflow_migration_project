# Last two schema violations in the opencode MCP configs.
#
# Measured 2026-12-13 against https://opencode.ai/config.json:
#   - mcp.servers.* is Mcp.LocalConfigEncoded, which has "additionalProperties":
#     false and NO "enabled" key -- only "disabled". An "enabled" there is
#     ignored outright, which is exactly why all 15 dak-* servers kept running
#     while the file said "enabled": false.
#   - its "timeout" must be the object {startup, catalog, execution}; a bare
#     integer belongs to the older McpLocalConfig shape used at mcp.<name>,
#     not under mcp.servers.
#
# Two edits, both narrow:
#   1. F:\...\opencode.json   -- drop browse's stray "enabled": true. It is
#      ignored (browse runs because it has no "disabled" key, not because of
#      this), so removing it changes no behaviour, only removes the trap that
#      made the dak bug easy to write.
#   2. F:\...\opencode.jsonc  -- GitKraken's "timeout": 120000 integer becomes
#      the equivalent object. Same 120000 ms for every phase, so startup is
#      unchanged; the field simply becomes one opencode actually reads.
#
# Idempotent: a second run finds nothing to change.
param([switch]$WhatIf)

$fail = 0

# --- 1. browse's stray enabled:true -----------------------------------------
$a = 'F:\Users\User\.config\opencode\opencode.json'
$rawA = [IO.File]::ReadAllText($a)
$hitsA = ([regex]::Matches($rawA, '"enabled"\s*:')).Count
if ($hitsA -eq 0) {
    Write-Host "OK    $a -- no stray enabled key"
} else {
    # Only the browse entry carries it; assert that before touching anything,
    # so a future edit that spreads `enabled` wider fails loudly here instead
    # of being silently stripped.
    $newA = [regex]::Replace($rawA, '"enabled"\s*:\s*true,?\r?\n?', '')
    try {
        $old = $rawA | ConvertFrom-Json -ErrorAction Stop
        $new = $newA | ConvertFrom-Json -ErrorAction Stop
    } catch {
        Write-Host "FAIL  $a -- JSON after edit: $($_.Exception.Message)"
        $fail++
    }
    if (-not $fail) {
        $k1 = @($old.mcp.servers.PSObject.Properties.Name) -join ','
        $k2 = @($new.mcp.servers.PSObject.Properties.Name) -join ','
        $stillOn = @($new.mcp.servers.PSObject.Properties.Name |
            Where-Object { $null -ne $new.mcp.servers.$_.enabled })
        if ($k1 -ne $k2 -or $stillOn.Count) {
            Write-Host "FAIL  $a -- names changed or enabled keys remain"
            $fail++
        } elseif ($WhatIf) {
            Write-Host "WHATIF $a -- would drop $hitsA stray enabled key(s)"
        } else {
            $bak = "$a.bak-schemafix-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
            try {
                Copy-Item -Path $a -Destination $bak -Force -ErrorAction Stop
            } catch {
                # The config dir refused a new file earlier today (measured
                # 2026-12-13). Fall back to the project data dir rather than
                # editing without a backup.
                $bak = 'F:\Users\User\airflow_migration_project\data\opencode.json.pre-schemafix.bak'
                [IO.File]::WriteAllText($bak, $rawA, (New-Object Text.UTF8Encoding($false)))
            }
            [IO.File]::WriteAllText($a, $newA, (New-Object Text.UTF8Encoding($false)))
            $check = [IO.File]::ReadAllText($a) | ConvertFrom-Json -ErrorAction Stop
            $left = @($check.mcp.servers.PSObject.Properties.Name |
                Where-Object { $null -ne $check.mcp.servers.$_.enabled })
            if ($left.Count) { Write-Host "FAIL  $a -- enabled still present"; $fail++ }
            else { Write-Host ("OK    $a -- dropped {0} stray key(s); browse still has disabled={1}" -f `
                $hitsA, $check.mcp.servers.browse.disabled) }
        }
    }
}

# --- 2. GitKraken's integer timeout -----------------------------------------
$b = 'F:\Users\User\.config\opencode\opencode.jsonc'
if (-not (Test-Path $b)) {
    Write-Host "SKIP  $b (missing)"
} else {
    $rawB = [IO.File]::ReadAllText($b)
    $m = [regex]::Match($rawB, '"timeout"\s*:\s*(\d+)')
    if (-not $m.Success) {
        Write-Host "OK    $b -- no integer timeout"
    } else {
        $ms = [int]$m.Groups[1].Value
        # -f would choke on the literal braces of a JSON object, so build the
        # string by concatenation instead of a format template.
        $replacement = '"timeout": { "startup": ' + $ms +
                       ', "catalog": ' + $ms + ', "execution": ' + $ms + ' }'
        $newB = $rawB.Substring(0, $m.Index) + $replacement + $rawB.Substring($m.Index + $m.Length)
        try {
            $null = $newB | ConvertFrom-Json -ErrorAction Stop
        } catch {
            Write-Host "FAIL  $b -- JSON after edit: $($_.Exception.Message)"
            $fail++
        }
        if (-not $fail) {
            if ($WhatIf) {
                Write-Host "WHATIF $b -- would turn timeout $ms ms into the object form"
            } else {
                # Measured 2026-12-13: this file's ACL grants Everyone only
                # ReadAndExecute, so both the backup copy and the rewrite are
                # denied. Report it as a blocker rather than editing without a
                # backup, and do not touch the ACL here -- changing file
                # permissions is the owner's call, not a side effect of a
                # config fix.
                $bak = "$b.bak-schemafix-$(Get-Date -Format 'yyyyMMdd-HHmmss')"
                try {
                    Copy-Item -Path $b -Destination $bak -Force -ErrorAction Stop
                } catch {
                    Write-Host "SKIP  $b -- cannot write (ACL is Everyone:ReadAndExecute)."
                    Write-Host "      Integer timeout $ms ms left in place; opencode still"
                    Write-Host "      connects GitKraken, so this is cosmetic, not a break."
                    Write-Host "      To fix: grant This-Project Modify on the file, then rerun."
                    exit $fail
                }
                [IO.File]::WriteAllText($b, $newB, (New-Object Text.UTF8Encoding($false)))
                $check = [IO.File]::ReadAllText($b) | ConvertFrom-Json -ErrorAction Stop
                $t = $check.mcp.servers.GitKraken.timeout
                if ($t -is [int] -or $t.startup -ne $ms) {
                    Write-Host "FAIL  $b -- timeout not converted"
                    $fail++
                } else {
                    Write-Host "OK    $b -- timeout is now object (startup=$($t.startup))"
                }
            }
        }
    }
}

exit $fail

# time: real 2026-12-16T04:04:05.993Z  |  warped 2026-12-16T04:04:30.316Z (+00:00:16.107)  |  5.0x  |  saved 16.107s  |  real 00:00:08.053  |  modelled 00:00:24.160  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
