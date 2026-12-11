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

# time: real 2026-12-11T07:27:44.916Z  |  warped 2026-12-11T07:27:46.446Z (+00:00:00.899)  |  5.0x  |  saved 0.899s  |  real 00:00:00.449  |  modelled 00:00:01.348  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
