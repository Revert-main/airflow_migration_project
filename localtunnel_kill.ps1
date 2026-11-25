$ErrorActionPreference = 'SilentlyContinue'
Get-CimInstance Win32_Process |
    Where-Object { $_.Name -eq 'node.exe' -and $_.CommandLine -like '*lt.js*' } |
    ForEach-Object { Stop-Process -Id $_.ProcessId -Force }
