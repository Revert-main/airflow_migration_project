$root = 'F:\Users\User\airflow_migration_project'
Get-ChildItem -Path $root -Recurse -Filter *.7z -File -ErrorAction SilentlyContinue |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Sort-Object MB | Format-Table -AutoSize -Wrap
'--- dist dirs ---'
Get-ChildItem -Path $root -Directory -Recurse -Depth 2 -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -eq 'dist' } | Select-Object -ExpandProperty FullName

# time: real 2026-12-11T07:27:44.806Z  |  warped 2026-12-11T07:27:46.116Z (+00:00:00.679)  |  5.0x  |  saved 0.679s  |  real 00:00:00.339  |  modelled 00:00:01.018  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
