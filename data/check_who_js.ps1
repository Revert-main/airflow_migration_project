$p = 'F:\Users\User\airflow_migration_project\pages\whoisthis.html'
$t = Get-Content -LiteralPath $p -Raw
Write-Host ('len=' + $t.Length)
$keys = @('BOT_FORMS','FORM_QUIPS','formQuick','voicePick','cycleVoice','setFormByName','speakViaServer','parseVoiceId','transformBot','buildFormQuick','updateFormBadge','rate=','pitch=')
foreach ($k in $keys) {
  $n = ([regex]::Matches($t, [regex]::Escape($k))).Count
  Write-Host ($k + '=' + $n)
}
# extract main inline script and syntax-check with node
$idx = $t.IndexOf('id="voiceBar"')
$scripts = [regex]::Matches($t, '(?s)<script>(.*?)</script>')
$i = 0
$fail = 0
foreach ($m in $scripts) {
  $i++
  $js = $m.Groups[1].Value
  if ($js.Length -lt 20) { continue }
  $tmp = Join-Path $env:TEMP ("who_js_$i.js")
  [System.IO.File]::WriteAllText($tmp, $js, (New-Object System.Text.UTF8Encoding($false)))
  $out = & node --check $tmp 2>&1
  if ($LASTEXITCODE -ne 0) {
    Write-Host ('JS_BLOCK_' + $i + '_FAIL')
    Write-Host ($out | Out-String)
    $fail++
  } else {
    Write-Host ('JS_BLOCK_' + $i + '_OK len=' + $js.Length)
  }
}
if ($fail -eq 0) { Write-Host 'WHO_HIS_JS_OK' } else { Write-Host ('WHO_HIS_JS_FAIL n=' + $fail); exit 1 }

# time: real 2026-12-16T04:04:05.177Z  |  warped 2026-12-16T04:04:27.868Z (+00:00:14.475)  |  5.0x  |  saved 14.475s  |  real 00:00:07.237  |  modelled 00:00:21.712  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
