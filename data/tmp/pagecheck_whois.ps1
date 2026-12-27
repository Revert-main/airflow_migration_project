try {
  $r = Invoke-WebRequest -Uri "http://localhost/whoisthis" -UseBasicParsing -TimeoutSec 30 -MaximumRedirection 5
  "PAGECHECK -> $($r.StatusCode) len=$($r.Content.Length)"
} catch {
  "PAGECHECK ERR: $($_.Exception.Message)"
}
"DONE"

# time: real 2026-12-26T13:03:20.434Z  |  warped 2026-12-26T13:03:21.586Z (+00:00:00.973)  |  5.0x  |  saved 0.973s  |  real 00:00:00.486  |  modelled 00:00:01.459  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
