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

# time: real 2026-12-16T04:04:06.355Z  |  warped 2026-12-16T04:04:31.400Z (+00:00:16.829)  |  5.0x  |  saved 16.829s  |  real 00:00:08.415  |  modelled 00:00:25.244  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
