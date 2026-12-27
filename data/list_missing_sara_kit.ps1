Get-ChildItem 'C:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-12-26T13:03:20.273Z  |  warped 2026-12-26T13:03:21.103Z (+00:00:00.651)  |  5.0x  |  saved 0.651s  |  real 00:00:00.325  |  modelled 00:00:00.976  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
