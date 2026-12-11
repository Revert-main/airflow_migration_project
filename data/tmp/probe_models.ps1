$env:XDG_DATA_HOME = 'F:\Users\User\airflow_migration_project\data\opencode-xdg'
$bin = 'F:\Users\User\AppData\Roaming\npm\node_modules\@opencode\cli\bin\opencode.exe'
foreach ($model in @('opencode/flint-40b-free','opencode/tidepool-alpha-free','opencode/hy4-flash-free','opencode/iceman-free')) {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  try {
    $out = & $bin run --standalone --model $model 'Reply with exactly: OK' 2>&1
    $text = ($out | Out-String).Trim()
    if ($text.Length -gt 180) { $text = $text.Substring(0,180) }
    "MODEL=$model exit=$LASTEXITCODE ms=$($sw.ElapsedMilliseconds) out=$text"
  } catch { "MODEL=$model ERR=$($_.Exception.Message)" }
}

# time: real 2026-12-11T07:27:44.958Z  |  warped 2026-12-11T07:27:46.572Z (+00:00:00.983)  |  5.0x  |  saved 0.983s  |  real 00:00:00.491  |  modelled 00:00:01.474  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
