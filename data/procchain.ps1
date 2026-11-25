$p = Get-CimInstance Win32_Process -Filter "ProcessId=$PID"
$chain = @()
while ($p -and $chain.Count -lt 15) {
  $cmd = if ($p.CommandLine) { $p.CommandLine.Substring(0, [Math]::Min(90, $p.CommandLine.Length)) } else { '' }
  $chain += ('PID=' + $p.ProcessId + ' ' + $p.Name + ' :: ' + $cmd)
  if ($p.ParentProcessId -eq 0) { break }
  $p = Get-CimInstance Win32_Process -Filter ("ProcessId=" + $p.ParentProcessId) -ErrorAction SilentlyContinue
}
$chain | ForEach-Object { $_ }
''
'--- 14260 children (is it running tools?) ---'
Get-CimInstance Win32_Process | Where-Object { $_.ParentProcessId -eq 14260 } | ForEach-Object {
  'child PID=' + $_.ProcessId + ' ' + $_.Name + ' :: ' + ($_.CommandLine -replace '\s+',' ').Substring(0, [Math]::Min(120, ($_.CommandLine -replace '\s+',' ').Length))
}

# time: real 2026-11-25T08:34:06.109Z  |  warped 2026-11-25T08:34:51.113Z (+00:00:03.722)  |  5.0x  |  saved 3.722s  |  real 00:00:01.861  |  modelled 00:00:05.583  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
