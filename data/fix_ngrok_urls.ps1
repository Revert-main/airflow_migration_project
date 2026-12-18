# fix_ngrok_urls.ps1 — replace old ngrok URL with current one in docs and state files.
$ErrorActionPreference = 'Continue'

'=== RUNBOOK.md section 1 ==='
$r = 'F:\Users\User\airflow_migration_project\RUNBOOK.md'
if (Test-Path $r) {
    $c = Get-Content $r -Raw
    $c2 = $c -replace '`https://gloating-parasail-various.ngrok-free.dev`', '`https://debating-device-satirical.ngrok-free.dev`'
    if ($c2 -ne $c) {
        Set-Content -Path $r -Value $c2 -Encoding UTF8
        'RUNBOOK.md: updated'
    } else { 'RUNBOOK.md: no match' }
} else { 'RUNBOOK.md missing' }

'=== LOCALHOST_MAP.md mermaid NGROK line ==='
$l = 'F:\Users\User\airflow_migration_project\LOCALHOST_MAP.md'
if (Test-Path $l) {
    $c3 = Get-Content $l -Raw
    $c4 = $c3 -replace 'gloating-parasail-various.ngrok-free.dev', 'debating-device-satirical.ngrok-free.dev'
    if ($c4 -ne $c3) {
        Set-Content -Path $l -Value $c4 -Encoding UTF8
        'LOCALHOST_MAP.md: NGROK line updated'
    } else { 'LOCALHOST_MAP.md: no match' }
} else { 'LOCALHOST_MAP.md missing' }

'=== LOCALHOST_MAP.md markdown table rows ==='
$ml = 'F:\Users\User\airflow_migration_project\LOCALHOST_MAP.md'
if (Test-Path $ml) {
    $c5 = Get-Content $ml -Raw
    $c6 = $c5 -replace 'gloating-parasail-various', 'debating-device-satirical'
    if ($c6 -ne $c5) {
        Set-Content -Path $ml -Value $c6 -Encoding UTF8
        'LOCALHOST_MAP.md: table rows updated'
    } else { 'LOCALHOST_MAP.md: no match' }
} else { 'LOCALHOST_MAP.md missing' }

'=== AI_SESSION_STATE.json verify note ==='
$s = 'F:\Users\User\airflow_migration_project\AI_SESSION_STATE.json'
if (Test-Path $s) {
    $c7 = Get-Content $s -Raw
    if ($c7 -match '_verify') { 'AI_SESSION_STATE.json: _verify note already present' }
    else { 'AI_SESSION_STATE.json: no _verify note' }
} else { 'missing' }

# time: real 2026-12-16T04:04:05.904Z  |  warped 2026-12-16T04:04:30.049Z (+00:00:15.929)  |  5.0x  |  saved 15.929s  |  real 00:00:07.964  |  modelled 00:00:23.893  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
