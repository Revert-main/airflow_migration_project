# check7.ps1 - parent of node :80 (PID 36772)
$ErrorActionPreference = 'SilentlyContinue'
"== parent of node :80 (36772) =="
$ppid = (Get-CimInstance Win32_Process -Filter "ProcessId=36772").ParentProcessId
"  ParentProcessId = " + $ppid
$par = Get-Process -Id $ppid -ErrorAction SilentlyContinue
if ($par) {
  "  parent name=$($par.ProcessName) started=$($par.StartTime.ToString('yyyy-MM-dd HH:mm'))"
  if ($par.CommandLine) { "  cmd=" + $par.CommandLine.Substring(0, [Math]::Min(150, $par.CommandLine.Length)) }
} else { "  parent not found PID=" + $ppid }

# time: real 2026-12-11T07:27:44.950Z  |  warped 2026-12-11T07:27:46.548Z (+00:00:00.967)  |  5.0x  |  saved 0.967s  |  real 00:00:00.483  |  modelled 00:00:01.450  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
