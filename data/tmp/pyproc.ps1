Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Select-Object ProcessId,ParentProcessId,@{n='Cmd';e={$_.CommandLine.Substring(0,[Math]::Min(160,$_.CommandLine.Length))}} |
  Sort-Object Cmd |
  Format-Table -AutoSize -Wrap |
  Out-String -Width 220

# time: real 2026-11-26T11:47:41.530Z  |  warped 2026-11-26T11:47:42.461Z (+00:00:00.756)  |  5.0x  |  saved 0.756s  |  real 00:00:00.378  |  modelled 00:00:01.134  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
