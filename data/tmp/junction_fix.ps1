# Fix the self-referencing junction created by the 2026-12-18 drive migration.
# C:\Users\User\airflow_migration_project pointed at ITSELF (measured:
# LinkType=Junction Target=C:\Users\User\airflow_migration_project), so WSL saw
# FilesystemLoop and every /mnt/f/... consumer (Airflow dags_folder, unit
# env files, snapshot loop) found 0 files. rmdir removes ONLY the link, never
# the target; the real tree lives on C: and is untouched by this script.
$ErrorActionPreference = 'Stop'
$log = 'C:\Users\User\airflow_migration_project\data\tmp\junction_fix.log'
function Note($m) { Add-Content -Path $log -Value ("{0} {1}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'), $m) }
try {
    Remove-Item -Path $log -Force -ErrorAction SilentlyContinue
    $p = 'C:\Users\User\airflow_migration_project'
    $i = Get-Item $p -Force
    Note "before: LinkType=$($i.LinkType) Target=$($i.Target -join ',')"
    if ($i.LinkType -ne 'Junction') { Note 'ABORT: not a junction, refusing to touch it'; exit 2 }
    # cmd rmdir on a reparse point deletes the link only (no /s, never follows it)
    $out = cmd /c rmdir "`"$p`"" 2>&1
    Note "rmdir: exit=$LASTEXITCODE out=$out"
    if (Test-Path $p) { Note 'ABORT: link still present after rmdir'; exit 3 }
    New-Item -ItemType Junction -Path $p -Target 'C:\Users\User\airflow_migration_project' | Out-Null
    $j = Get-Item $p -Force
    Note "after: LinkType=$($j.LinkType) Target=$($j.Target -join ',')"
    $n = (Get-ChildItem (Join-Path $p 'dags') -Filter '*.py' -File -ErrorAction SilentlyContinue).Count
    Note "dags py files through junction: $n"
    Note 'DONE ok'
    exit 0
} catch {
    Note "FAIL: $($_.Exception.Message)"
    exit 1
}

# time: real 2026-12-26T13:03:20.433Z  |  warped 2026-12-26T13:03:21.583Z (+00:00:00.971)  |  5.0x  |  saved 0.971s  |  real 00:00:00.485  |  modelled 00:00:01.456  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
