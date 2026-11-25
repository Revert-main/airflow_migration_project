try {
  $r = Invoke-WebRequest -Uri "http://localhost/whoisthis" -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
  "PAGECHECK -> $($r.StatusCode) len=$($r.Content.Length)"
} catch {
  "PAGECHECK ERR: $($_.Exception.Message)"
}
"DONE"

# time: real 2026-11-25T08:34:06.910Z  |  warped 2026-11-25T08:34:53.514Z (+00:00:05.322)  |  5.0x  |  saved 5.322s  |  real 00:00:02.662  |  modelled 00:00:07.984  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
