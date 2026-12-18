# Repoint tool_registry.json's WSL commands from /mnt/c/ to /mnt/f/.
#
# Measured 2026-12-13: the project moved to F:, and WSL's airflow.cfg says
# dags_folder = /mnt/f/... . The /mnt/c/ copy still exists but is a frozen
# read-only tree (dr-xr-xr-x, newest dag 2026-12-08, 23 .py files) while F:
# holds 74 .py files with 2026-12-13 writes. All five paths the registry names
# resolve ONLY on F: -- C:N F:Y for every one -- so every wsl command in the
# registry pointed at a file that is not there. That is exactly what
# tool_gaps.json reported as DEAD with "No such file or directory".
#
# Only the /mnt/c/Users/User/airflow_migration_project prefix and the single
# /mnt/c/Users/User/win_code_mcp.py path are rewritten. Nothing else in the
# file is touched, and the windows/vm command arrays are left alone: they are
# already correct (Windows paths point at F:/, vm uses {env:} refs).
# Idempotent -- a second run finds no /mnt/c/ left and changes nothing.
param([switch]$WhatIf)

$path = 'F:\Users\User\airflow_migration_project\data\tool_registry.json'
$raw = [IO.File]::ReadAllText($path)

$projectC = '/mnt/c/Users/User/airflow_migration_project'
$projectF = '/mnt/f/Users/User/airflow_migration_project'
$winCodeC = '/mnt/c/Users/User/win_code_mcp.py'
$winCodeF = '/mnt/f/Users/User/win_code_mcp.py'

$hitsProject = ([regex]::Matches($raw, [regex]::Escape($projectC))).Count
$hitsWinCode = ([regex]::Matches($raw, [regex]::Escape($winCodeC))).Count
if ($hitsProject -eq 0 -and $hitsWinCode -eq 0) {
    Write-Host 'OK    nothing to change (no /mnt/c/ paths left)'
    exit 0
}

$new = $raw.Replace($projectC, $projectF).Replace($winCodeC, $winCodeF)

# Parse both, confirm every tool name and every machine key survived, and
# confirm no /mnt/c/ remains. A path rewrite that silently drops a tool would
# be worse than the bug it fixes.
try {
    $old = $raw | ConvertFrom-Json -ErrorAction Stop
    $newJ = $new | ConvertFrom-Json -ErrorAction Stop
} catch {
    Write-Host "FAIL  JSON parse after edit: $($_.Exception.Message)"
    exit 1
}
$oldTools = @($old.tools.PSObject.Properties.Name) -join ','
$newTools = @($newJ.tools.PSObject.Properties.Name) -join ','
if ($oldTools -ne $newTools) { Write-Host 'FAIL  tool name set changed'; exit 1 }

$bad = @()
foreach ($t in $newJ.tools.PSObject.Properties) {
    foreach ($m in $t.Value.machines.PSObject.Properties) {
        foreach ($c in @($m.Value.command)) {
            if ($c -is [string] -and $c.StartsWith('/mnt/c/')) { $bad += "$($t.Name)/$($m.Name): $c" }
        }
    }
}
if ($bad.Count) { Write-Host "FAIL  /mnt/c/ still present:`n  $($bad -join "`n  ")"; exit 1 }

if ($WhatIf) {
    Write-Host ("WHATIF would rewrite {0} project path(s) and {1} win_code path(s); {2} tool(s) kept" -f `
        $hitsProject, $hitsWinCode, @($newJ.tools.PSObject.Properties).Count)
    exit 0
}

$stamp = Get-Date -Format 'yyyyMMdd-HHmmss'
$backup = "F:\Users\User\airflow_migration_project\data\tool_registry.json.bak-mntfix-$stamp"
[IO.File]::WriteAllText($backup, $raw, (New-Object Text.UTF8Encoding($false)))
[IO.File]::WriteAllText($path, $new, (New-Object Text.UTF8Encoding($false)))

# Re-read from disk: only the file on disk counts as done.
$check = [IO.File]::ReadAllText($path) | ConvertFrom-Json -ErrorAction Stop
$checkTools = @($check.tools.PSObject.Properties.Name) -join ','
$checkC = ([regex]::Matches([IO.File]::ReadAllText($path), '/mnt/c/')).Count
if ($checkTools -ne $oldTools -or $checkC -ne 0) {
    Write-Host 'FAIL  post-write verification mismatch'
    exit 1
}

Write-Host ("OK    rewrote {0} project + {1} win_code path(s); backup {2}" -f `
    $hitsProject, $hitsWinCode, (Split-Path $backup -Leaf))
exit 0

# time: real 2026-12-16T04:04:06.450Z  |  warped 2026-12-16T04:04:31.687Z (+00:00:17.021)  |  5.0x  |  saved 17.021s  |  real 00:00:08.510  |  modelled 00:00:25.531  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
