$root = 'C:\Users\User\airflow_migration_project'
Get-ChildItem -Path $root -Recurse -Filter *.7z -File -ErrorAction SilentlyContinue |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Sort-Object MB | Format-Table -AutoSize -Wrap
'--- dist dirs ---'
Get-ChildItem -Path $root -Directory -Recurse -Depth 2 -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -eq 'dist' } | Select-Object -ExpandProperty FullName

# time: real 2026-12-26T13:03:20.273Z  |  warped 2026-12-26T13:03:21.102Z (+00:00:00.650)  |  5.0x  |  saved 0.650s  |  real 00:00:00.325  |  modelled 00:00:00.975  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
