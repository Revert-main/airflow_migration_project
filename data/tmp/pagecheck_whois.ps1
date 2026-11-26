try {
  $r = Invoke-WebRequest -Uri "http://localhost/whoisthis" -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
  "PAGECHECK -> $($r.StatusCode) len=$($r.Content.Length)"
} catch {
  "PAGECHECK ERR: $($_.Exception.Message)"
}
"DONE"

# time: real 2026-11-26T11:47:41.529Z  |  warped 2026-11-26T11:47:42.458Z (+00:00:00.754)  |  5.0x  |  saved 0.754s  |  real 00:00:00.377  |  modelled 00:00:01.131  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
