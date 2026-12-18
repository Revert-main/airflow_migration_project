$node = 'F:\Program Files\whatisthis\app\node.exe'
$src = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$o = 'C:\ProgramData\whatisthis\logs\manual-out.log'
$e = 'C:\ProgramData\whatisthis\logs\manual-err.log'
Remove-Item $o, $e -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $node -ArgumentList @($src) -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
"pid=" + $p.Id

# time: real 2026-12-16T04:04:06.150Z  |  warped 2026-12-16T04:04:30.787Z (+00:00:16.421)  |  5.0x  |  saved 16.421s  |  real 00:00:08.210  |  modelled 00:00:24.631  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
