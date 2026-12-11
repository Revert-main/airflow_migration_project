Get-ChildItem 'F:\Users\User\airflow_migration_project\pages\*.html' | ForEach-Object {
  $c = Get-Content $_.FullName -Raw
  if ($c -notmatch 'sara-kit\.js') { $_.Name }
}

# time: real 2026-12-11T07:27:44.806Z  |  warped 2026-12-11T07:27:46.117Z (+00:00:00.680)  |  5.0x  |  saved 0.680s  |  real 00:00:00.339  |  modelled 00:00:01.019  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
