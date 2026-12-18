$ErrorActionPreference = 'SilentlyContinue'
"--- all node processes ---"
Get-CimInstance Win32_Process -Filter "Name='node.exe'" | ForEach-Object {
  $cmd = ''
  try { $cmd = ($_ | Select-Object -ExpandProperty CommandLine); if ($cmd) { $cmd = $cmd.Substring(0, [Math]::Min(200, $cmd.Length)) } } catch { $cmd = '?' }
  "pid=$($_.ProcessId) $cmd"
}

"--- scheduled tasks (whatisthis / portal / opencode) ---"
Get-ScheduledTask | Where-Object { $_.TaskName -match 'whatisthis|portal|opencode|VSCODE0|mode|infinity' } | ForEach-Object {
  "task=$($_.TaskName) state=$($_.State) lastResult=$($_.LastTaskResult)"
}

"--- all listening ports (recent) ---"
Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue | Select-Object -First 60 LocalAddress,LocalPort,State,OwningProcess | Format-Table -AutoSize | Out-String

# time: real 2026-12-16T04:04:06.049Z  |  warped 2026-12-16T04:04:30.483Z (+00:00:16.219)  |  5.0x  |  saved 16.219s  |  real 00:00:08.109  |  modelled 00:00:24.328  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
