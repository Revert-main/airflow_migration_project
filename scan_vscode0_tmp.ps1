$ErrorActionPreference = 'SilentlyContinue'
Write-Output '=== PSDrives ==='
Get-PSDrive -PSProvider FileSystem | ForEach-Object {
  Write-Output ('  {0}: used={1}GB free={2}GB root={3}' -f $_.Name, [math]::Round($_.Used / 1GB, 1), [math]::Round($_.Free / 1GB, 1), $_.Root)
}
Write-Output '=== H:\VSCODE0_LOCALHOST_UI ==='
if (Test-Path 'H:\VSCODE0_LOCALHOST_UI') {
  Write-Output '  EXISTS'
  Get-ChildItem 'H:\VSCODE0_LOCALHOST_UI' -Force | Select-Object -First 20 | ForEach-Object {
    Write-Output ('    ' + $_.Mode + ' ' + $_.Name)
  }
} else {
  Write-Output '  MISSING'
}
Write-Output '=== 8096 listener ==='
Get-NetTCPConnection -LocalPort 8096 -State Listen | ForEach-Object {
  Write-Output ('  LISTEN ' + $_.LocalAddress + ':' + $_.LocalPort + ' pid=' + $_.OwningProcess)
}
Write-Output '=== 8096 / public_bridge processes ==='
Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -match '8096|public_bridge' } | ForEach-Object {
  Write-Output ('  PROC ' + $_.ProcessId + ' ' + $_.Name + ' :: ' + $_.CommandLine)
}
