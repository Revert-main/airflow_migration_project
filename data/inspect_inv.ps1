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

# time: real 2026-12-11T07:27:44.792Z  |  warped 2026-12-11T07:27:46.076Z (+00:00:00.653)  |  5.0x  |  saved 0.653s  |  real 00:00:00.325  |  modelled 00:00:00.978  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
