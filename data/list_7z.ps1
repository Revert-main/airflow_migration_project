$root = 'F:\Users\User\airflow_migration_project'
Get-ChildItem -Path $root -Recurse -Filter *.7z -File -ErrorAction SilentlyContinue |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Sort-Object MB | Format-Table -AutoSize -Wrap
'--- dist dirs ---'
Get-ChildItem -Path $root -Directory -Recurse -Depth 2 -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -eq 'dist' } | Select-Object -ExpandProperty FullName

# time: real 2026-11-25T08:34:05.707Z  |  warped 2026-11-25T08:34:49.906Z (+00:00:02.918)  |  5.0x  |  saved 2.918s  |  real 00:00:01.459  |  modelled 00:00:04.377  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
