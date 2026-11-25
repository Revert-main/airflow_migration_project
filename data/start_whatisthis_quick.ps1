$node = 'F:\Program Files\whatisthis\app\node.exe'
$src = 'F:\Users\User\airflow_migration_project\chocolate_server\whatisthis\standalone.cjs'
$o = 'C:\ProgramData\whatisthis\logs\manual-out.log'
$e = 'C:\ProgramData\whatisthis\logs\manual-err.log'
Remove-Item $o, $e -ErrorAction SilentlyContinue
$p = Start-Process -FilePath $node -ArgumentList @($src) -PassThru -WindowStyle Hidden -RedirectStandardOutput $o -RedirectStandardError $e
"pid=" + $p.Id

# time: real 2026-11-25T08:34:06.472Z  |  warped 2026-11-25T08:34:52.202Z (+00:00:04.448)  |  5.0x  |  saved 4.448s  |  real 00:00:02.224  |  modelled 00:00:06.672  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
