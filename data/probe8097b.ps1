$ErrorActionPreference = 'SilentlyContinue'
"--- K:\VSCODE0_LOCALHOST_UI ---"
Get-ChildItem 'K:\VSCODE0_LOCALHOST_UI' | Select-Object Name, Length, LastWriteTime | Format-Table -AutoSize | Out-String

"--- how is pid 36196 started (parent) ---"
$p = Get-CimInstance Win32_Process -Filter 'ProcessId=36196'
"parentId=$($p.ParentProcessId) started=$($p.CreationDate)"
$par = Get-CimInstance Win32_Process -Filter "ProcessId=$($p.ParentProcessId)"
if ($par) { "parent=$($par.Name) cmd=$($par.CommandLine)" } else { "parent gone (orphaned)" }

"--- logs (newest 3) ---"
Get-ChildItem 'K:\VSCODE0_LOCALHOST_UI' -Recurse -Include *.log, *.err, *.out |
  Sort-Object LastWriteTime -Descending | Select-Object -First 3 |
  ForEach-Object { "=== $($_.FullName) ($($_.LastWriteTime)) ==="; (Get-Content $_.FullName -Tail 25) -join "`n" }

"--- scheduled tasks mentioning vscode0/screensys/duo ---"
Get-ScheduledTask | Where-Object { $_.TaskName -match 'vscode0|screensys|duo|VSCODE0' } |
  ForEach-Object { "$($_.TaskName) state=$($_.State)" }

"--- startup shortcuts ---"
Get-ChildItem "$env:APPDATA\Microsoft\Windows\Start Menu\Programs\Startup" | ForEach-Object { $_.Name }

"--- screensys config port ---"
(Get-Content 'C:\screensys\config.json' -Raw | ConvertFrom-Json).port

# time: real 2026-12-11T07:27:44.844Z  |  warped 2026-12-11T07:27:46.229Z (+00:00:00.754)  |  5.0x  |  saved 0.754s  |  real 00:00:00.377  |  modelled 00:00:01.131  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
