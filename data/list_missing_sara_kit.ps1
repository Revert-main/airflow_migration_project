Get-ChildItem 'F:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-11-25T08:34:05.712Z  |  warped 2026-11-25T08:34:49.922Z (+00:00:02.929)  |  5.0x  |  saved 2.929s  |  real 00:00:01.464  |  modelled 00:00:04.393  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
