# Elevated one-shot sync round 3: encoding-fix files project -> Program Files.
$ErrorActionPreference = 'Continue'
$proj = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis'
$live = 'F:\Program Files\whatisthis\app\whatisthis'
$log = 'F:\Users\User\airflow_migration_project\logs\pf-sync-20261212.log'
"start $(Get-Date -Format o)" | Out-File $log -Encoding utf8
foreach ($f in @('terminal.cjs','index.cjs','status_probe.cjs','thiscode\server.cjs','thiscode\lib\core.cjs','thiscode\lib\amd_service.cjs')) {
    try {
        if (Test-Path "$live\$f") {
            Copy-Item "$live\$f" "$live\$f.bak-20261212-enc" -Force
            Copy-Item "$proj\$f" "$live\$f" -Force
            $a = (Get-FileHash "$proj\$f" -Algorithm MD5).Hash
            $b = (Get-FileHash "$live\$f" -Algorithm MD5).Hash
            "$f synced match=$($a -eq $b)" | Out-File $log -Append -Encoding utf8
        } else {
            "$f NOT-IN-PF skip" | Out-File $log -Append -Encoding utf8
        }
    } catch {
        "$f FAILED $($_.Exception.Message)" | Out-File $log -Append -Encoding utf8
    }
}
"done $(Get-Date -Format o)" | Out-File $log -Append -Encoding utf8

# time: real 2026-12-16T04:04:06.628Z  |  warped 2026-12-16T04:04:32.222Z (+00:00:17.378)  |  5.0x  |  saved 17.378s  |  real 00:00:08.688  |  modelled 00:00:26.066  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
