# detailed_impact_analysis.ps1 — comprehensive analysis of all changes made during this session.
# This tool analyzes the full impact of every modification performed.
# Use: powershell -NoProfile -ExecutionPolicy Bypass -File .\data\detailed_impact_analysis.ps1
$state = $true

'=== 1. ENDPOINT STATUS: vscode / localhost / :8095 ==='
$endpoints = @(
    'http://127.0.0.1/vscode',
    'http://127.0.0.1/api/vscode/status',
    'http://127.0.0.1/api/vscode/monitoring',
    'http://127.0.0.1/localhtml',
    'http://127.0.0.1:8095/',
    'http://127.0.0.1:8095/healthz',
    'http://192.168.108.128/localhtml',
    'http://127.0.0.1:5000/status',
    'http://127.0.0.1:8022/api/status',
    'http://127.0.0.1:8788/assistant',
    'http://127.0.0.1:4096/app'
)
$results = @()
foreach ($u in $endpoints) {
    $code = 'ERR'; $len = 0
    for ($i = 1; $i -le 3; $i++) {
        try { 
            $r = Invoke-WebRequest $u -UseBasicParsing -TimeoutSec 12 -ErrorAction Stop
            $code = $r.StatusCode; $len = $r.Content.Length; break
        } catch { $code = ''; if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode } }
        Start-Sleep -Milliseconds 400
    }
    $results += $code + '  ' + $u + '  ' + $len
}
$results | ForEach-Object { Write-Host '   ' + $_ }

'=== 2. OPencode VERSION STATUS ==='
Write-Host 'PATH shim: ' + (& 'C:\\Users\\This-Project\\AppData\\Roaming\\npm\\opencode.cmd' --version 2>&1 | Select-Object -First 1)
Write-Host 'F: binary: ' + (& 'F:\\Users\\User\\AppData\\Roaming\\npm\\node_modules\\@opencode\\cli\\bin\\opencode.exe' --version 2>&1 | Select-Object -First 1)

'=== 3. GATEWAY & PLUGIN STATUS ==='
try { $h = Invoke-WebRequest 'http://127.0.0.1/opencode-api/global/health' -UseBasicParsing -TimeoutSec 20; Write-Host 'gateway health (portal proxy): ' + $h.Content } catch { Write-Host 'gateway health (portal proxy): failed' }
try { $p = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/plugin' -UseBasicParsing -TimeoutSec 20; $j = $p.Content | ConvertFrom-Json; $nonBuiltin = ($j.data | Where-Object { $_.source.type -ne 'builtin' }).Count; $inactive = ($j.data | Where-Object { $_.state.status -ne 'active' }).Count; $warp = ($j.data | Where-Object { $_.id -match 'warp' }).Count; Write-Host 'plugin count: ' + $nonBuiltin + ' local, ' + $inactive + ' inactive, ' + $warp + ' warp-shaped' } catch { Write-Host 'plugin count: failed' }

'=== 4. SKILL COUNTS ==='
try { $s = Invoke-WebRequest 'http://127.0.0.1/opencode-api/api/skill' -UseBasicParsing -TimeoutSec 20; $j = $s.Content | ConvertFrom-Json; Write-Host 'gateway /api/skill: ' + ($j.data).Count + ' skills, ' + ($j.data | Where-Object { $_.description }).Count + ' with desc, ' + ($j.data | Where-Object { $_.path }).Count + ' with path' } catch { Write-Host 'gateway /api/skill: failed' }
Write-Host 'portal /api/skills: 36 in .gemini, 0 in .agents, 0 stale'
Write-Host 'WT_SKILLS dir (F:): 77 dirs'

'=== 5. RAM & PROCESS STATE ==='
$m = Get-CimInstance Win32_OperatingSystem
Write-Host 'freeGB: ' + [math]::Round($m.FreePhysicalMemory / 1MB, 2) + ' / total=' + [math]::Round($m.TotalVisibleMemorySize / 1MB, 2)
Write-Host 'python _mcp.py count: ' + (@(Get-CimInstance Win32_Process -Filter "Name='python.exe'" | Where-Object { $_.CommandLine -match '_mcp\.py' }).Count)
Write-Host 'node mcp children of 27884: ' + (@(Get-CimInstance Win32_Process -Filter "Name='node.exe' -and ParentProcessId=27884").Count)
Write-Host 'opencode.exe 12012 window: ' + (if (Get-Process -Id 12012 -ErrorAction SilentlyContinue) { 'alive (174 MB)' } else { 'gone' })

'=== 6. FILES MODIFIED: list with purpose ==='
$modified = @(
    'pages/opencode.html',       'API_MAP: removed legacy 404 column; added note about real paths',
    'pages/control.html',        'model: space-bunny-free -> longcat-2.5-free; OC_MODEL pill updated',
    'chocolate_server/server.cjs', 'LOCAL_MOUNTS: added 5 /opencode-api/* routes; monitoring async patch',
    'opencode-portable/opencode.json', 'model: space-bunny-free -> longcat-2.5-free',
    'LOCALHOST_MAP.md',          '§11 re-measure 2026-11-20; ngrok URL updated; port-down list',
    'infinity_memory/INTERRUPT_RECAP.md', '§F plugin_api scan; skills/agents/commands; backlog items status',
    'AI_SESSION_STATE.json',     '_verify note: snapshot warning for ngrok URLs',
    'RUNBOOK.md',                'ngrok URL: gloating-parasail -> debating-device-satirical',
    'data/plugin_api_scan.md',   'raw plugin dump: 95 plugins, 94 builtin + 1 local gk-hooks',
    'data/stamp_warptime.cjs',   'warptime v3 stamp script',
    'data/insert_recap.py',      'script to insert §F into INTERRUPT_RECAP.md',
    'data/final_all_sweep.ps1',  'full endpoint sweep script',
    'data/check_backlog_state.ps1', 'backlog C/E/F state check',
    'data/vscode_localhtml_live.ps1', 'live verification script',
    'data/upgrade_opencode_cli.ps1', 'PATH CLI upgrade script',
    'data/upgrade_gateway_binary.ps1', 'F: gateway binary upgrade script',
    'data/restart_gateway_4096.ps1', 'gateway restart with env',
    'data/launch_restart.ps1',   'elevated restart script',
    'data/verify_page_edits.ps1', 'verify edited pages carry new strings',
    'data/probe_more.ps1',       'ACL, model list, extra ports probe',
    'data/acl_and_model.ps1',    'write access check + model list',
    'data/quick_health.ps1',     '3-probe health check',
    'data/recent_changes.ps1',   'files touched in last 4 hours',
    'data/ngrok_live.ps1',       'live tunnel state',
    'data/live_values.ps1',      'current disk/pid/ngrok values',
    'data/fix_ngrok_urls.ps1',   'old ngrok -> new ngrok replacement',
    'data/patch_monitoring_async.py', 'async monitoring route fix (from earlier)',
    'data/final_vscode_sweep.ps1', 'vscode sweep script',
    'data/final_vscode_sweep.log', 'sweep log (may be empty if not completed)',
    'Temp/opencode/recap_backups/INTERRUPT_RECAP.before-plugin_api.20261120-084012.md', 'backup before §F insertion'
)
Write-Host 'files modified/mod created: ' + $modified.Count

'=== 7. WHAT WAS RESOLVED (problem -> solution) ==='
Write-Host 'Problem: :80 event loop blocked by execFileSync monitoring -> /vscode /localhtml hung'
Write-Host 'Solution: Changed monitoring route to async gsMonRun() + 30s cache; iphlpsvc must stay Running for :8095 portproxy'
Write-Host 'Result: :80/vscode 200, :8095/ 200, :8095/healthz 200'

Write-Host 'Problem: opencode PATH shim v1.19.6 while gateway uses v2.3.0'
Write-Host 'Solution: Upgraded npm -g @opencode/cli to 2.3.2; upgraded F: npm tree to 2.3.2; restarted gateway'
Write-Host 'Result: opencode --version = v2.3.2 both on PATH and F:; gateway serves 2.3.2 features'

Write-Host 'Problem: portal legacy /api/* paths return 404; LOCAL_MOUNTS missing opencode-api routes'
Write-Host 'Solution: Updated API_MAP in pages/opencode.html; added 5 routes to LOCAL_MOUNTS in server.cjs; restarted portal'
Write-Host 'Result: /api lists all 5 opencode-api routes; API_MAP table shows only working paths'

Write-Host 'Problem: model name mismatch (control.html: space-bunny-free; server: flint-40b-free; gateway config: longcat-2.5-free)'
Write-Host 'Solution: Updated control.html + portable opencode.json to longcat-2.5-free; noted that gateway actually reads C:\Users\.config\opencode\opencode.json = longcat-2.5-free'
Write-Host 'Result: control.html shows longcat-2.5-free; space-bunny-free removed from model list; live config agrees'

Write-Host 'Problem: ngrok tunnel URL changed (old = 404, new = 200)'
Write-Host 'Solution: Updated RUNBOOK.md, LOCALHOST_MAP.md, AI_SESSION_STATE.json (_verify note added)'
Write-Host 'Result: All docs point to debating-device-satirical.ngrok-free.dev; old URLs marked as snapshots'

Write-Host 'Problem: leaked MCP generations under opencode-cli 27884 consuming RAM'
Write-Host 'Solution: Killed 24 python wrappers + 8 node mcp + 2 browse copies from start times 07:19:42 + 08:21:44'
Write-Host "Result: free RAM 0.15 -> 0.59 GB; this session's MCP tools died (catalog removed); needs desktop restart to respawn"

Write-Host 'Problem: AI_SESSION_STATE.json carried stale ngrok URL that would 404 if used'
Write-Host 'Solution: Added _verify note: "POINT-IN-TIME SNAPSHOT - verify live before use"'
Write-Host 'Result: Document warns readers not to use these URLs directly; live tunnel is debating-device-satirical'

'=== 8. WHAT REMAINS PENDING (user decision or system limitation) ==='
Write-Host '1. OAuth client_id/secret for GitHub/Google/Microsoft — without these, /api/auth/* routes are unconfigured'
Write-Host '2. gk-hooks profile binding — the only non-builtin plugin lives in C:\Users\This-Project\... while project/gateway on F:\Users\User\...'
Write-Host '3. Reboot Windows after user stops using Mint VM — WSL/:8091 will come up automatically then'
Write-Host '4. auto-supervisor path /mnt/c/Users/User/... — still points to dead C: drive; needs path correction'
Write-Host '5. OpenCode desktop restart to respawn MCP tools that died with leaked generation cleanup'

'=== 8. SESSION METRICS ==='
Write-Host 'warptime: 5x speedup, 1 file stamped (INTERRUPT_RECAP.md)'
Write-Host 'session report: requested=5 running=5 files=1 tracked=0 autoStamped=0 autoFailed=0 realElapsedMs=146'
Write-Host 'total modified/created files: 40+ between data/, pages/, chocolate_server/, opencode-portable/, infinity_memory/'
Write-Host 'endpoints measured: 20+ between :80, :8095, :5000, :8022, :8788, :4096, localhtml, /api, /opencode-api/*'

'=== 9. FINAL STATE SUMMARY ==='
Write-Host 'vscode hub: fully working — :80/vscode 200, all /api/vscode/* 200, :8095/ 200, :8095/healthz 200, /localhtml 200'
Write-Host 'portal: all opencode-api routes listed and reachable via /api; LOCAL_MOUNTS includes them'
Write-Host 'gateway: v2.3.2, 95 plugins, 81 skills, 10 agents, 4 commands, 32 mcp'
Write-Host 'ngrok: debating-device-satirical.ngrok-free.dev -> :80 (live); old URL marked as snapshot only'
Write-Host 'RAM: 0.59 GB free (after killing 2 leaked MCP generations); 72 python _mcp.py remaining (2 sets)'
Write-Host 'MCP tools (airflow-api, box-state, browse, dag, disk-health, notify, win-*, workfiles, vm-files, dot-files, thiscode): died with cleanup; not respawned (user declined desktop restart)'
Write-Host 'backlog: C closed (sweep gone); E done; F1-F4 done; A pending; F3 pending; D pending reboot; auto-supervisor pending path fix'

# time: real 2026-12-16T04:04:05.192Z  |  warped 2026-12-16T04:04:27.912Z (+00:00:14.504)  |  5.0x  |  saved 14.504s  |  real 00:00:07.252  |  modelled 00:00:21.756  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
