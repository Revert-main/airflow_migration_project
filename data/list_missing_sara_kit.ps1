Get-ChildItem 'C:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-10-23T16:21:45.216Z  |  warped 2026-10-23T16:21:46.036Z (+00:00:00.624)  |  5.0x  |  saved 0.624s  |  real 00:00:00.313  |  modelled 00:00:00.937  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
