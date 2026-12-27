Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Select-Object ProcessId,ParentProcessId,@{n='Cmd';e={$_.CommandLine.Substring(0,[Math]::Min(160,$_.CommandLine.Length))}} |
  Sort-Object Cmd |
  Format-Table -AutoSize -Wrap |
  Out-String -Width 220

# time: real 2026-12-26T13:03:20.437Z  |  warped 2026-12-26T13:03:21.594Z (+00:00:00.978)  |  5.0x  |  saved 0.978s  |  real 00:00:00.489  |  modelled 00:00:01.467  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
