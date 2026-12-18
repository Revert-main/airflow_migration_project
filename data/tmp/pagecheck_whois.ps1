try {
  $r = Invoke-WebRequest -Uri "http://localhost/whoisthis" -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
  "PAGECHECK -> $($r.StatusCode) len=$($r.Content.Length)"
} catch {
  "PAGECHECK ERR: $($_.Exception.Message)"
}
"DONE"

# time: real 2026-12-16T04:04:06.372Z  |  warped 2026-12-16T04:04:31.453Z (+00:00:16.865)  |  5.0x  |  saved 16.865s  |  real 00:00:08.432  |  modelled 00:00:25.297  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
