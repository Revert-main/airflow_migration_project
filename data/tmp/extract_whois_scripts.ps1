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

# time: real 2026-12-11T07:27:44.955Z  |  warped 2026-12-11T07:27:46.562Z (+00:00:00.976)  |  5.0x  |  saved 0.976s  |  real 00:00:00.488  |  modelled 00:00:01.464  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
