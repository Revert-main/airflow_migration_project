# VSCODE0 (storage/animation UI) must leave 8097 so screensys can own it.
$vscode = 'K:\VSCODE0_LOCALHOST_UI\server.js'
$node = 'C:\Program Files\nodejs\node.exe'
$py = 'F:\Python314\pythonw.exe'
$targets = @(
  @{ Port=8097; Match='*VSCODE0_LOCALHOST_UI*server.js*' },
  @{ Port=8098; Match='*VSCODE0_LOCALHOST_UI*server.js*' }
)
foreach ($t in $targets) {
  $owners = @(Get-NetTCPConnection -LocalPort $t.Port -State Listen -ErrorAction SilentlyContinue | ForEach-Object { $_.OwningProcess } | Sort-Object -Unique)
  foreach ($pid_ in $owners) { taskkill /pid $pid_ /F 2>&1 | Out-String }
}
Start-Sleep -Seconds 3
"8097 free: " + (@(Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue).Count -eq 0)

# screensys on 8097 (duo eyes/hands)
$so = 'F:\Users\User\airflow_migration_project\logs\screensys-out.log'
$se = 'F:\Users\User\airflow_migration_project\logs\screensys-err.log'
Remove-Item $so,$se -ErrorAction SilentlyContinue
$sp = Start-Process -FilePath $py -ArgumentList 'C:\screensys\screensys.py' -WorkingDirectory 'C:\screensys' -PassThru -WindowStyle Hidden -RedirectStandardOutput $so -RedirectStandardError $se
"screensys pid=" + $sp.Id

# VSCODE0 on 8098
$vo = 'K:\VSCODE0_LOCALHOST_UI\logs\server-out.log'
$ve = 'K:\VSCODE0_LOCALHOST_UI\logs\server-err.log'
Remove-Item $vo,$ve -ErrorAction SilentlyContinue
$vp = Start-Process -FilePath $node -ArgumentList ('"' + $vscode + '"') -WorkingDirectory 'K:\VSCODE0_LOCALHOST_UI' -PassThru -WindowStyle Hidden -RedirectStandardOutput $vo -RedirectStandardError $ve
"vscode0 pid=" + $vp.Id
Start-Sleep -Seconds 12
"8097 listeners: " + (((@(Get-NetTCPConnection -LocalPort 8097 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"8098 listeners: " + (((@(Get-NetTCPConnection -LocalPort 8098 -State Listen -ErrorAction SilentlyContinue)) | ForEach-Object { $_.OwningProcess }) -join ',')
"--- screensys err tail ---"
Get-Content $se -ErrorAction SilentlyContinue | Select-Object -Last 8

# time: real 2026-11-25T08:34:05.826Z  |  warped 2026-11-25T08:34:50.263Z (+00:00:03.156)  |  5.0x  |  saved 3.156s  |  real 00:00:01.578  |  modelled 00:00:04.734  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
