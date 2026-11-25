$ErrorActionPreference = 'SilentlyContinue'
Write-Output '=== ALL FILESYSTEM DRIVES ==='
Get-PSDrive -PSProvider FileSystem | ForEach-Object { Write-Output ('  DRIVE ' + $_.Name + ' -> ' + $_.Root) }
Write-Output '=== EXHAUSTIVE NAME SCAN: VSCODE0 (no result cap, depth 8) ==='
$matches = 0
foreach ($drive in (Get-PSDrive -PSProvider FileSystem | Where-Object { $_.Name -match '^[A-Z]$' })) {
  $root = $drive.Root
  Write-Output ('--- scanning ' + $root)
  Get-ChildItem -LiteralPath $root -Force -Depth 8 -ErrorAction SilentlyContinue |
    Where-Object { $_.Name -match 'VSCODE0' -or $_.FullName -match 'VSCODE0_LOCALHOST_UI' } |
    ForEach-Object { $script:matches++; Write-Output ('  HIT ' + $_.FullName) }
}
Write-Output ('TOTAL HITS = ' + $matches)
Write-Output '=== WSL stale mount check ==='
Write-Output ('K: windows root -> ' + (Test-Path 'K:\VSCODE0_LOCALHOST_UI'))
