# sweep0.ps1 - list all drives + top-level dirs
$ErrorActionPreference='SilentlyContinue'
"=== ALL FILESYSTEM DRIVES ==="
Get-PSDrive -PSProvider FileSystem | Sort-Object Name | ForEach-Object {
  $free = [math]::Round($_.Free/1GB,1); $used=[math]::Round($_.Used/1GB,1)
  "  $($_.Name):\ used=$used GB free=$free GB root=$($_.Root)"
}
"=== TOP-LEVEL DIRS OF EACH DRIVE ==="
foreach($d in (Get-PSDrive -PSProvider FileSystem | Sort-Object Name)){
  "  --- $($d.Name): ---"
  Get-ChildItem $d.Root -Directory -ErrorAction SilentlyContinue | Select-Object -First 20 | ForEach-Object { "    $($_.Name)" }
}

# time: real 2026-11-26T11:47:41.534Z  |  warped 2026-11-26T11:47:42.471Z (+00:00:00.761)  |  5.0x  |  saved 0.761s  |  real 00:00:00.382  |  modelled 00:00:01.143  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
