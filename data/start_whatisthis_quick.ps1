$node = 'F:\Program Files\whatisthis\app\node.exe'
$src = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$o = 'C:\ProgramData\whatisthis\logs\manual-out.log'
$e = 'C:\ProgramData\whatisthis\logs\manual-err.log'
Remove-Item $o, $e -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $node -ArgumentList @($src) -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
"pid=" + $p.Id

# time: real 2026-12-11T07:27:44.917Z  |  warped 2026-12-11T07:27:46.450Z (+00:00:00.902)  |  5.0x  |  saved 0.902s  |  real 00:00:00.450  |  modelled 00:00:01.352  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
