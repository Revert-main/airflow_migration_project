$root = 'F:\Users\User\airflow_migration_project'
Get-ChildItem -Path $root -Recurse -Filter *.7z -File -ErrorAction SilentlyContinue |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Sort-Object MB | Format-Table -AutoSize -Wrap
'--- dist dirs ---'
Get-ChildItem -Path $root -Directory -Recurse -Depth 2 -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -eq 'dist' } | Select-Object -ExpandProperty FullName

# time: real 2026-12-16T04:04:05.971Z  |  warped 2026-12-16T04:04:30.250Z (+00:00:16.064)  |  5.0x  |  saved 16.064s  |  real 00:00:08.031  |  modelled 00:00:24.095  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
