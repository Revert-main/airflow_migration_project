$root = 'C:\Users\User\airflow_migration_project'
Get-ChildItem -Path $root -Recurse -Filter *.7z -File -ErrorAction SilentlyContinue |
  Select-Object FullName, @{n='MB';e={[math]::Round($_.Length/1MB,1)}}, LastWriteTime |
  Sort-Object MB | Format-Table -AutoSize -Wrap
'--- dist dirs ---'
Get-ChildItem -Path $root -Directory -Recurse -Depth 2 -ErrorAction SilentlyContinue |
  Where-Object { $_.Name -eq 'dist' } | Select-Object -ExpandProperty FullName

# time: real 2026-10-23T16:21:45.215Z  |  warped 2026-10-23T16:21:46.034Z (+00:00:00.623)  |  5.0x  |  saved 0.623s  |  real 00:00:00.312  |  modelled 00:00:00.935  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
