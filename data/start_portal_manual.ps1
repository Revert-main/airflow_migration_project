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

# time: real 2026-11-25T08:34:06.447Z  |  warped 2026-11-25T08:34:52.126Z (+00:00:04.398)  |  5.0x  |  saved 4.398s  |  real 00:00:02.199  |  modelled 00:00:06.597  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
