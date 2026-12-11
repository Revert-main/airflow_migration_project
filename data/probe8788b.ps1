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

# time: real 2026-12-11T07:27:44.845Z  |  warped 2026-12-11T07:27:46.235Z (+00:00:00.759)  |  5.0x  |  saved 0.759s  |  real 00:00:00.378  |  modelled 00:00:01.137  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
