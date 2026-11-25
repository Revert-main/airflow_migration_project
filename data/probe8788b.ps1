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

# time: real 2026-11-25T08:34:05.999Z  |  warped 2026-11-25T08:34:50.781Z (+00:00:03.500)  |  5.0x  |  saved 3.500s  |  real 00:00:01.751  |  modelled 00:00:05.252  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
