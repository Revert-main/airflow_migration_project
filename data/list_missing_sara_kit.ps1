Get-ChildItem 'F:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-12-16T04:04:05.973Z  |  warped 2026-12-16T04:04:30.254Z (+00:00:16.065)  |  5.0x  |  saved 16.065s  |  real 00:00:08.033  |  modelled 00:00:24.098  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
