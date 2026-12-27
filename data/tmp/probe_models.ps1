$env:XDG_DATA_HOME = 'C:\Users\User\airflow_migration_project\data\opencode-xdg'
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

# time: real 2026-12-26T13:03:20.436Z  |  warped 2026-12-26T13:03:21.591Z (+00:00:00.977)  |  5.0x  |  saved 0.977s  |  real 00:00:00.488  |  modelled 00:00:01.465  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
