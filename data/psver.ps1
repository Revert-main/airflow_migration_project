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

# time: real 2026-10-07T10:36:26.133Z  |  warped 2026-10-07T10:36:26.557Z (+00:00:00.335)  |  5.0x  |  saved 0.335s  |  real 00:00:00.168  |  modelled 00:00:00.503  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
