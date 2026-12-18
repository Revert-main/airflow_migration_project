Write-Output ('PS51=' + $PSVersionTable.PSVersion.ToString())
$pwsh = Get-Command pwsh -ErrorAction SilentlyContinue
if ($pwsh) {
    $v = & pwsh -NoProfile -Command '$PSVersionTable.PSVersion.ToString()'
    Write-Output ('pwsh=' + $v)
    Write-Output ('pwshPath=' + $pwsh.Source)
} else {
    Write-Output 'pwsh=NOT_FOUND'
}
$ps7 = @(
  'C:\Program Files\PowerShell\7\pwsh.exe',
  'C:\Program Files\PowerShell\7-preview\pwsh.exe'
) | Where-Object { Test-Path $_ } | Select-Object -First 1
if ($ps7) { Write-Output ('ps7path=' + $ps7) }

# time: real 2026-12-16T04:04:06.073Z  |  warped 2026-12-16T04:04:30.554Z (+00:00:16.265)  |  5.0x  |  saved 16.265s  |  real 00:00:08.133  |  modelled 00:00:24.398  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
