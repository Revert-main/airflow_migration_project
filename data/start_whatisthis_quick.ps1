$node = 'C:\Program Files\whatisthis\app\node.exe'
$src = 'C:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$o = 'C:\ProgramData\whatisthis\logs\manual-out.log'
$e = 'C:\ProgramData\whatisthis\logs\manual-err.log'
Remove-Item $o, $e -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $node -ArgumentList @($src) -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
"pid=" + $p.Id

# time: real 2026-12-26T13:03:20.393Z  |  warped 2026-12-26T13:03:21.463Z (+00:00:00.891)  |  5.0x  |  saved 0.891s  |  real 00:00:00.445  |  modelled 00:00:01.336  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
