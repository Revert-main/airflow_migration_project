$j = Get-Content -LiteralPath 'C:\Users\User\airflow_migration_project\file_inventory.json' -Raw | ConvertFrom-Json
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

# time: real 2026-10-07T10:36:26.109Z  |  warped 2026-10-07T10:36:26.483Z (+00:00:00.286)  |  5.0x  |  saved 0.286s  |  real 00:00:00.144  |  modelled 00:00:00.430  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
