$node = 'C:\Program Files\nodejs\node.exe'
$here = 'F:\Users\User\airflow_migration_project\chocolate_server'
$out = 'F:\Users\User\airflow_migration_project\logs\portal-out.log'
$err = 'F:\Users\User\airflow_migration_project\logs\portal-err.log'
$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
$p = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $here 'server.cjs') + '"') `
                    -WorkingDirectory $here -WindowStyle Hidden `
                    -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
"pid=" + $p.Id

# time: real 2026-12-16T04:04:06.148Z  |  warped 2026-12-16T04:04:30.779Z (+00:00:16.415)  |  5.0x  |  saved 16.415s  |  real 00:00:08.208  |  modelled 00:00:24.623  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
