# probe8095.ps1 — why is 8095 dead while portproxy rule exists?
$ErrorActionPreference = 'SilentlyContinue'

Write-Output '=== PID 13468 (owns 8090/8091/8092) ==='
Get-CimInstance Win32_Process -Filter 'ProcessId=13468' |
    Select-Object ProcessId, Name, CommandLine |
    Format-List | Out-String -Width 250

Write-Output '=== PID 21544 (port 80) ==='
Get-CimInstance Win32_Process -Filter 'ProcessId=21544' |
    Select-Object ProcessId, Name, CommandLine, CreationDate |
    Format-List | Out-String -Width 250

Write-Output '=== iphlpsvc (portproxy engine) ==='
$s = Get-Service iphlpsvc -ErrorAction SilentlyContinue
if ($s) { Write-Output ('Status=' + $s.Status + '  StartType=' + $s.StartType) } else { Write-Output 'iphlpsvc NOT FOUND' }

Write-Output '=== portproxy rule ==='
netsh interface portproxy show all

Write-Output '=== direct connect to 127.0.0.1:8090 ==='
$t = Test-NetConnection -ComputerName 127.0.0.1 -Port 8090 -WarningAction SilentlyContinue
Write-Output ('TcpTestSucceeded=' + $t.TcpTestSucceeded)

Write-Output '=== direct connect to 127.0.0.1:8095 ==='
$t2 = Test-NetConnection -ComputerName 127.0.0.1 -Port 8095 -WarningAction SilentlyContinue
Write-Output ('TcpTestSucceeded=' + $t2.TcpTestSucceeded)

Write-Output '=== CURRENT LAN IPv4 (active adapters) ==='
Get-NetIPAddress -AddressFamily IPv4 -ErrorAction SilentlyContinue |
    Where-Object { $_.IPAddress -notlike '127.*' -and $_.IPAddress -notlike '169.254.*' } |
    Select-Object IPAddress, InterfaceAlias, AddressState |
    Format-Table -AutoSize | Out-String -Width 140

Write-Output '=== health.local_ip as server reports ==='
try {
    $h = Invoke-WebRequest -Uri 'http://127.0.0.1:80/tools/health' -UseBasicParsing -TimeoutSec 15
    Write-Output $h.Content
} catch { Write-Output ('health ERR: ' + $_.Exception.Message) }

# time: real 2026-12-16T04:04:06.042Z  |  warped 2026-12-16T04:04:30.463Z (+00:00:16.205)  |  5.0x  |  saved 16.205s  |  real 00:00:08.102  |  modelled 00:00:24.307  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
