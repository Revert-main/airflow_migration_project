$ErrorActionPreference = 'SilentlyContinue'
"--- fresh HTTP probe 8097 ---"
try {
  $sw = [Diagnostics.Stopwatch]::StartNew()
  $r = Invoke-WebRequest -Uri 'http://127.0.0.1:8097/api/status' -TimeoutSec 6 -UseBasicParsing
  $sw.Stop()
  "OK $($r.StatusCode) in $($sw.ElapsedMilliseconds)ms len=$($r.RawContentLength)"
  ($r.Content.Substring(0, [Math]::Min(300, $r.Content.Length)))
} catch { "FAIL $($_.Exception.Message)" }

"--- VSCODE0 task detail ---"
$t = Get-ScheduledTask -TaskName 'VSCODE0_LOCALHOST_UI'
$t.State
$t.Actions | ForEach-Object { "action: $($_.Execute) $($_.Arguments) wd=$($_.WorkingDirectory)" }
$t.Settings.RestartInterval; $t.Settings.RestartCount; $t.Settings.MultipleInstances
$info = Get-ScheduledTaskInfo -TaskName 'VSCODE0_LOCALHOST_UI'
"lastRun=$($info.LastRunTime) lastResult=$($info.LastTaskResult) nextRun=$($info.NextRunTime)"

"--- VSCODE0 config.json ---"
Get-Content 'K:\VSCODE0_LOCALHOST_UI\config.json' -Raw

"--- screensys history: which port did it log? ---"
$lg = 'C:\screensys\storage\logs\service.log'
if (Test-Path $lg) {
  "log size=$((Get-Item $lg).Length) mtime=$((Get-Item $lg).LastWriteTime)"
  Select-String -Path $lg -Pattern 'port|8097|listen|started' -CaseSensitive:$false |
    Select-Object -Last 8 | ForEach-Object { $_.Line }
} else { "no service.log" }

"--- screensys config mtime ---"
Get-Item 'C:\screensys\config.json' | Select-Object LastWriteTime | Format-List | Out-String

# time: real 2026-12-11T07:27:44.844Z  |  warped 2026-12-11T07:27:46.230Z (+00:00:00.755)  |  5.0x  |  saved 0.755s  |  real 00:00:00.377  |  modelled 00:00:01.132  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
