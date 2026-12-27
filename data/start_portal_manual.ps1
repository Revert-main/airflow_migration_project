$node = 'C:\Program Files\nodejs\node.exe'
$here = 'C:\Users\User\airflow_migration_project\chocolate_server'
$out = 'C:\Users\User\airflow_migration_project\logs\portal-out.log'
$err = 'C:\Users\User\airflow_migration_project\logs\portal-err.log'
$env:OPENCODE_GATEWAY_PORT = '4096'
$env:SARA_WORKFILES_OPEN = '1'
$p = Start-Process -FilePath $node -ArgumentList ('"' + (Join-Path $here 'server.cjs') + '"') `
                    -WorkingDirectory $here -WindowStyle Hidden `
                    -RedirectStandardOutput $out -RedirectStandardError $err -PassThru
"pid=" + $p.Id

# time: real 2026-12-26T13:03:20.392Z  |  warped 2026-12-26T13:03:21.459Z (+00:00:00.887)  |  5.0x  |  saved 0.887s  |  real 00:00:00.444  |  modelled 00:00:01.331  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
