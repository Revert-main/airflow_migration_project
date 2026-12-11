Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Select-Object ProcessId,ParentProcessId,@{n='Cmd';e={$_.CommandLine.Substring(0,[Math]::Min(160,$_.CommandLine.Length))}} |
  Sort-Object Cmd |
  Format-Table -AutoSize -Wrap |
  Out-String -Width 220

# time: real 2026-12-11T07:27:44.958Z  |  warped 2026-12-11T07:27:46.574Z (+00:00:00.985)  |  5.0x  |  saved 0.985s  |  real 00:00:00.491  |  modelled 00:00:01.476  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
