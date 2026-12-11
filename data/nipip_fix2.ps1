# Repair pass for env.ps1: the first patch's end marker swallowed the three
# derivation lines (NIPIP / NIPIP_WINDOWS_HOST / NIPIP_MINT_HOST). Re-add them
# right after $env:NIPIP_MINT, only if absent. Same ACL reason as nipip_live.ps1:
# runs Windows-side with elevation.

$ErrorActionPreference = 'Stop'
$p = 'F:\Users\User\opencode-portable\env.ps1'
$log = 'F:\Users\User\airflow_migration_project\logs\nipip_patch.log'
function Log([string]$m) { Add-Content -Path $log -Value $m -Encoding utf8 }

try { $text = [IO.File]::ReadAllText($p) } catch { Log ("read failed: " + $_.Exception.Message); exit 3 }

if ($text -like '*NIPIP_WINDOWS_HOST = $env:NIPIP_WINDOWS*') { Log 'already has derivation lines'; 'ok'; exit 0 }

$nl = if ($text.Contains("`r`n")) { "`r`n" } else { "`n" }
$anchor = '$env:NIPIP_MINT    = ' + "'" + '192.168.108.1' + "'"
if (-not $text.Contains($anchor)) { Log 'anchor not found - file unchanged'; exit 2 }

$add = @(
    '$env:NIPIP         = "$env:NIPIP_WINDOWS|$env:NIPIP_MINT"',
    '$env:NIPIP_WINDOWS_HOST = $env:NIPIP_WINDOWS + ''.nip.io''',
    '$env:NIPIP_MINT_HOST    = $env:NIPIP_MINT + ''.nip.io'''
) -join $nl

$text = $text.Replace(($anchor), ($anchor + $nl + $add))
try { [IO.File]::WriteAllText($p, $text, [Text.UTF8Encoding]::new($false)) }
catch { Log ("write failed: " + $_.Exception.Message); exit 4 }

Log 'derivation lines restored'
'restored'

# time: real 2026-12-11T07:27:44.828Z  |  warped 2026-12-11T07:27:46.181Z (+00:00:00.722)  |  5.0x  |  saved 0.722s  |  real 00:00:00.361  |  modelled 00:00:01.083  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
