$html = Get-Content -Raw "F:\Users\User\airflow_migration_project\pages\whoisthis.html"
$pattern = '(?s)<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)</script>'
$matches = [regex]::Matches($html, $pattern)
"INLINE_SCRIPT_BLOCKS=" + $matches.Count
$dir = "C:\Users\This-Project\AppData\Local\Temp\opencode"
New-Item -ItemType Directory -Force -Path $dir | Out-Null
for ($i = 1; $i -le $matches.Count; $i++) {
  $js = $matches[$i-1].Groups[1].Value
  $tmp = Join-Path $dir ("whoisthis_chk_" + $i + ".js")
  [System.IO.File]::WriteAllText($tmp, $js)
  & node --check $tmp 2>&1 | Out-String | ForEach-Object { $_ }
  "CHECK_$i=$LASTEXITCODE"
}
"DONE"

# time: real 2026-12-16T04:04:06.365Z  |  warped 2026-12-16T04:04:31.432Z (+00:00:16.851)  |  5.0x  |  saved 16.851s  |  real 00:00:08.425  |  modelled 00:00:25.276  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
