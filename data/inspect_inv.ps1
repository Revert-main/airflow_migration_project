$j = Get-Content -LiteralPath 'F:\Users\User\airflow_migration_project\file_inventory.json' -Raw | ConvertFrom-Json
Write-Output '=== META KEYS ==='
$j.meta.PSObject.Properties | ForEach-Object { Write-Output ($_.Name + '=' + ($_.Value | Out-String).Trim()) }
Write-Output '=== FILE0 KEYS ==='
$j.files[0].PSObject.Properties | ForEach-Object { Write-Output ($_.Name + ' = ' + $_.Value) }
Write-Output '=== TOP-LEVEL KEYS ==='
$j.PSObject.Properties.Name -join ', '
Write-Output '=== LANGUAGES TOP-LEVEL ==='
if ($j.PSObject.Properties.Name -contains 'languages') {
    $j.languages | Select-Object -First 5 | ConvertTo-Json -Compress
} else { Write-Output 'no top-level languages' }

# time: real 2026-11-25T08:34:05.594Z  |  warped 2026-11-25T08:34:49.567Z (+00:00:02.692)  |  5.0x  |  saved 2.692s  |  real 00:00:01.346  |  modelled 00:00:04.038  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
