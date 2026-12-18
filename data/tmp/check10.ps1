# check10.ps1 - audit shift notes / commands about mint + localhost
$ErrorActionPreference = 'SilentlyContinue'

"== A. shift notes containing 'localhost' or 'mint' (last 2 days, via :80/api/truth/shifts) =="
try {
  $r = Invoke-WebRequest "http://127.0.0.1/api/truth/shifts" -UseBasicParsing -TimeoutSec 15 -ErrorAction Stop
  $j = $r.Content | ConvertFrom-Json
  "  HTTP $($r.StatusCode) days=" + (($j.days | ForEach-Object { $_.date }) -join ',')
  foreach ($d in $j.days) {
    foreach ($s in $d.shifts) {
      $items = $s.items
      if ($items) {
        foreach ($it in $items) {
          $txt = '' + $it.text
          if ($txt -imatch 'localhost|mint') {
            "  [$($d.date) $($s.shift)] $($it.kind)/$($it.source): " + $txt.Substring(0, [Math]::Min(220, $txt.Length))
          }
        }
      }
    }
  }
} catch { "  FAIL: " + $_.Exception.Message.Substring(0, [Math]::Min(150, $_.Exception.Message.Length)) }

"== B. memory log dir JSONL files =="
$logdir = 'E:\sara_memory\memory\log'
Get-ChildItem $logdir -File -ErrorAction SilentlyContinue | Select-Object -Last 5 | ForEach-Object { "  " + $_.Name + " size=" + $_.Length }

"== C. grep in memory log for 'mint ลง localhost' / 'localhost' near mint (last 2 days) =="
$files = Get-ChildItem $logdir -File -Filter '*.jsonl' -ErrorAction SilentlyContinue | Sort-Object LastWriteTime -Descending | Select-Object -First 4
foreach ($f in $files) {
  Get-Content $f.FullName -ErrorAction SilentlyContinue | Select-Object -Last 400 | ForEach-Object {
    if ($_ -imatch 'mint' -and $_ -imatch 'localhost') { "  $($f.Name): " + $_.Substring(0, [Math]::Min(240, $_.Length)) }
  }
}

# time: real 2026-12-16T04:04:06.285Z  |  warped 2026-12-16T04:04:31.192Z (+00:00:16.691)  |  5.0x  |  saved 16.691s  |  real 00:00:08.345  |  modelled 00:00:25.036  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
