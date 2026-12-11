# Backup E:\whoisthis_db → project infinity_memory\backup_whoisthis_db
$ErrorActionPreference = 'Stop'
$src = 'E:\whoisthis_db'
$dst = 'F:\Users\User\airflow_migration_project\infinity_memory\backup_whoisthis_db'
if (-not (Test-Path -LiteralPath $src)) { Write-Output "MISSING $src"; exit 1 }
New-Item -ItemType Directory -Force -Path $dst | Out-Null
$files = Get-ChildItem -LiteralPath $src -File -Recurse
$copied = 0
foreach ($f in $files) {
  $rel = $f.FullName.Substring($src.Length).TrimStart('\')
  $out = Join-Path $dst $rel
  $outDir = Split-Path -Parent $out
  if (-not (Test-Path -LiteralPath $outDir)) { New-Item -ItemType Directory -Force -Path $outDir | Out-Null }
  Copy-Item -LiteralPath $f.FullName -Destination $out -Force
  $copied++
}
$stamp = Get-Date -Format 'yyyy-MM-dd_HH-mm-ss'
$manifest = Join-Path $dst ("MANIFEST_" + $stamp + ".json")
@{
  source = $src
  dest = $dst
  files = $copied
  bytes = ($files | Measure-Object Length -Sum).Sum
  utc_plus_7 = [System.TimeZoneInfo]::ConvertTimeBySystemTimeZoneId((Get-Date).ToUniversalTime(), 'SE Asia Standard Time').ToString('yyyy-MM-dd HH:mm:ss')
} | ConvertTo-Json | Set-Content -LiteralPath $manifest -Encoding UTF8
Write-Output ("OK files=" + $copied + " bytes=" + (($files | Measure-Object Length -Sum).Sum) + " → " + $dst)

# time: real 2026-12-11T07:27:44.678Z  |  warped 2026-12-11T07:27:45.732Z (+00:00:00.423)  |  5.0x  |  saved 0.423s  |  real 00:00:00.211  |  modelled 00:00:00.634  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
