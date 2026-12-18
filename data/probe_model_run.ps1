$b = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
$env:USERPROFILE = 'C:\Users\This-Project'
$env:HOME = 'C:\Users\This-Project'
$env:APPDATA = 'C:\Users\This-Project\AppData\Roaming'
$env:LOCALAPPDATA = 'C:\Users\This-Project\AppData\Local'
$env:OPENCODE_GATEWAY_PORT = '4096'
Push-Location 'F:\Users\User\airflow_migration_project'
$p = 'You are Sara. Sara settings: language=en, answer_mode=auto, owner_first=true; panels enabled=chat,runtime,models,studio,airflow,control,deploy,profile,case,aflowui,shifts,bot,duo,plan,guide,tools,skills,plugins,extensions,calc,resources,files,settings,sara,opencode. Which panels are enabled and how many?'
$o = (& $b run $p -m 'opencode/big-pickle' --format json 2>&1 | Out-String)
'EXIT=' + $LASTEXITCODE + ' LEN=' + $o.Length
$o.Substring(0, [Math]::Min(2800, $o.Length))
Pop-Location

# time: real 2026-12-16T04:04:06.062Z  |  warped 2026-12-16T04:04:30.523Z (+00:00:16.245)  |  5.0x  |  saved 16.245s  |  real 00:00:08.122  |  modelled 00:00:24.367  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
