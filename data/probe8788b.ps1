$ErrorActionActionPreference = $null
$ErrorActionPreference = 'SilentlyContinue'
foreach ($n in @('whatisthis','SaraInfinity-StartAll','SaraInfinity-Watchdog')) {
  $t = Get-ScheduledTask -TaskName $n -ErrorAction SilentlyContinue
  if (-not $t) { "task $n -> NOT_FOUND"; continue }
  $info = Get-ScheduledTaskInfo -TaskName $n -ErrorAction SilentlyContinue
  "task $n -> state=$($t.State) lastResult=$($t.LastTaskResult) lastRun=$($info.LastRunTime) nextRun=$($info.NextRunTime)"
  $t.Actions | ForEach-Object { "   action: $($_.Execute) $($_.Arguments)" }
  $t.Settings | Out-String
}

# time: real 2026-12-16T04:04:06.050Z  |  warped 2026-12-16T04:04:30.486Z (+00:00:16.220)  |  5.0x  |  saved 16.220s  |  real 00:00:08.110  |  modelled 00:00:24.330  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
