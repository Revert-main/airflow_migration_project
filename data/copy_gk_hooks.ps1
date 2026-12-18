# copy_gk_hooks.ps1 — keep a copy of the only non-builtin plugin on F:.
$ErrorActionPreference = 'Continue'

$src = 'C:\Users\This-Project\.config\opencode\plugins\gk-hooks'
$dst = 'F:\Users\User\.config\opencode\plugins\gk-hooks'

if (-not (Test-Path $src)) { Write-Error ('source missing: ' + $src); exit 1 }

if (-not (Test-Path $dst)) {
    New-Item -ItemType Directory -Path (Split-Path $dst) -Force | Out-Null
    Copy-Item $src $dst -Recurse -Force
    'COPIED'
} else {
    'DEST EXISTS (left as is)'
}

'--- source ---'
Get-ChildItem $src -Recurse -File | ForEach-Object {
    '   {0}  {1} B' -f $_.FullName.Replace($src, ''), $_.Length
}
'--- destination ---'
if (Test-Path $dst) {
    Get-ChildItem $dst -Recurse -File | ForEach-Object {
        '   {0}  {1} B' -f $_.FullName.Replace($dst, ''), $_.Length
    }
}

# time: real 2026-12-16T04:04:05.183Z  |  warped 2026-12-16T04:04:27.885Z (+00:00:14.487)  |  5.0x  |  saved 14.487s  |  real 00:00:07.243  |  modelled 00:00:21.730  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
