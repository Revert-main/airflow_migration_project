Get-ChildItem 'C:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-10-07T10:36:26.114Z  |  warped 2026-10-07T10:36:26.500Z (+00:00:00.298)  |  5.0x  |  saved 0.298s  |  real 00:00:00.149  |  modelled 00:00:00.447  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
