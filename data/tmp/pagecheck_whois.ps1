try {
  $r = Invoke-WebRequest -Uri "http://localhost/whoisthis" -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
  "PAGECHECK -> $($r.StatusCode) len=$($r.Content.Length)"
} catch {
  "PAGECHECK ERR: $($_.Exception.Message)"
}
"DONE"

# time: real 2026-12-11T07:27:44.957Z  |  warped 2026-12-11T07:27:46.570Z (+00:00:00.982)  |  5.0x  |  saved 0.982s  |  real 00:00:00.490  |  modelled 00:00:01.472  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
