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

# time: real 2026-12-26T13:03:20.441Z  |  warped 2026-12-26T13:03:21.605Z (+00:00:00.985)  |  5.0x  |  saved 0.985s  |  real 00:00:00.493  |  modelled 00:00:01.478  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
