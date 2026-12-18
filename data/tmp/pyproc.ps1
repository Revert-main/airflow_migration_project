Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Select-Object ProcessId,ParentProcessId,@{n='Cmd';e={$_.CommandLine.Substring(0,[Math]::Min(160,$_.CommandLine.Length))}} |
  Sort-Object Cmd |
  Format-Table -AutoSize -Wrap |
  Out-String -Width 220

# time: real 2026-12-16T04:04:06.374Z  |  warped 2026-12-16T04:04:31.460Z (+00:00:16.869)  |  5.0x  |  saved 16.869s  |  real 00:00:08.435  |  modelled 00:00:25.304  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
