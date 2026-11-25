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

# time: real 2026-11-25T08:34:06.120Z  |  warped 2026-11-25T08:34:51.146Z (+00:00:03.744)  |  5.0x  |  saved 3.744s  |  real 00:00:01.872  |  modelled 00:00:05.617  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
