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

# time: real 2026-12-16T04:04:05.950Z  |  warped 2026-12-16T04:04:30.186Z (+00:00:16.020)  |  5.0x  |  saved 16.020s  |  real 00:00:08.010  |  modelled 00:00:24.030  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
