Get-CimInstance Win32_Process -Filter "Name='python.exe'" |
  Select-Object ProcessId,ParentProcessId,@{n='Cmd';e={$_.CommandLine.Substring(0,[Math]::Min(160,$_.CommandLine.Length))}} |
  Sort-Object Cmd |
  Format-Table -AutoSize -Wrap |
  Out-String -Width 220

# time: real 2026-11-25T08:34:06.924Z  |  warped 2026-11-25T08:34:53.558Z (+00:00:05.353)  |  5.0x  |  saved 5.353s  |  real 00:00:02.676  |  modelled 00:00:08.029  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
