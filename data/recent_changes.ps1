# recent_changes.ps1 — files touched in the last 4 hours (who restored old values?)
$ErrorActionPreference = 'SilentlyContinue'
$cut = (Get-Date).AddHours(-4)
Get-ChildItem 'F:\Users\User\airflow_migration_project' -Recurse -File -ErrorAction SilentlyContinue |
    Where-Object {
        $_.LastWriteTime -gt $cut -and
        $_.FullName -notmatch '\\(node_modules|\.git|\.venv|logs|__pycache__|_archive)\\' -and
        $_.Length -lt 5MB
    } |
    Sort-Object LastWriteTime -Descending |
    Select-Object -First 35 |
    ForEach-Object {
        '{0}  {1,8} B  {2}' -f $_.LastWriteTime.ToString('HH:mm:ss'), $_.Length, $_.FullName.Replace('F:\Users\User\airflow_migration_project\', '')
    }

# time: real 2026-12-11T07:27:44.867Z  |  warped 2026-12-11T07:27:46.300Z (+00:00:00.802)  |  5.0x  |  saved 0.802s  |  real 00:00:00.400  |  modelled 00:00:01.202  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
