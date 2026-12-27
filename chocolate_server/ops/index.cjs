'use strict';

/* ===========================================================================
   ops — the machine's own control surface, and the back end for /ops.

   Two jobs, and they exist together on purpose.

   `GET /api/ops/status` answers "what is actually running", from both sides of the
   divide. That matters more than it sounds: this box runs Windows services and WSL2
   services, and a check that only asks one side reports a healthy machine while the
   other half is down. Twice today that is exactly what happened — the portal was up and
   Airflow could not see a single DAG file, because the 9p mount that carries them had
   wedged and every Airflow status page said "0 dags" as if they had been deleted.

   `POST /api/ops/run` runs the maintenance scripts. Only a fixed list, each with a
   timeout, because a page that can run any command on the machine is a much larger thing
   to hand to a browser than a page that can show you one.

   Everything it reports is measured here. Nothing is carried over from another module's
   idea of the state, because that is how a panel shows green for something that is down.
   =========================================================================== */

const { execFile, exec } = require('child_process');
const http = require('http');
const net = require('net');
const path = require('path');
const fs = require('fs');
/* Mint's current IP comes from the DHCP lease, read at call time (mint_ip.cjs):
   the guest drifted 196.128 -> 196.130 on its 2026-12-24 reboot and vmnetdhcp
   refuses reservations, so a literal address in this table goes stale. */
const { leaseIp: mintLeaseIp } = require('../mint_ip.cjs');

const PROJECT = path.resolve(__dirname, '..', '..');

/* --- the things that should be running, and how to ask each one honestly -------
   `check` is the request that must answer 200. Chosen per service: a wrong check is a
   false failure or, worse, a false pass. */
const SERVICES = [
    { id: 'chocolate', label: 'Portal', port: 80, url: 'http://127.0.0.1/tools/health', note: 'this page, /control, /hub' },
    { id: 'whatisthis', label: 'Assistant', port: 8788, url: 'http://127.0.0.1:8788/api/botphotal/health', note: '/assistant and /setup (LAN bind 0.0.0.0)' },
    { id: 'public-bridge', label: 'Public bridge', port: 8096, url: 'http://127.0.0.1:8096/healthz', note: 'Cloudflare public dispatch: /code, /local/<key>, else portal' },
    { id: 'modechat', label: 'Mode Chat', port: 8022, url: 'http://127.0.0.1:8022/api/status', note: 'dev/test/prod/build/staging' },
    { id: 'infapi', label: 'Infinity API', port: 5000, url: 'http://127.0.0.1:5000/status', note: 'the api system' },
    { id: 'control-panel', label: 'Control panel', port: 8000, url: 'http://127.0.0.1:8000/', note: 'auto runner control panel, LAN bind' },
    { id: 'screensys', label: 'Screensys', port: 8097, url: 'http://127.0.0.1:8097/status', note: 'duo eyes/hands transport' },
    { id: 'vscode-page', label: 'VSCode page proxy', port: 8095, url: 'http://127.0.0.1:8095/healthz', note: 'LAN view of /vscode; code-server on :8090' },
    { id: 'wtagent', label: 'WT Agent', port: 8192, url: 'http://127.0.0.1:8192/health', note: 'thiscode_agent backend for /assistant: calc, settings, models, files', timeout: 30000 },
    { id: 'duo-http', label: 'Duo HTTP', port: 8193, url: 'http://127.0.0.1:8193/health', note: 'long-lived HTTP front for the duo MCP tools (loopback only)' },
    { id: 'firefox-http', label: 'Firefox HTTP', port: 8194, url: 'http://127.0.0.1:8194/health', note: 'long-lived HTTP front for the firefox-launcher tools' },
    { id: 'opencode-gateway', label: 'OpenCode gateway', port: 4096, url: 'http://127.0.0.1:4096/', note: 'opencode serve --service (LAN bind)' },
    { id: 'ngrok', label: 'ngrok tunnel', port: 4040, url: 'http://127.0.0.1:4040/api/tunnels', note: 'public HTTPS via static domain -> portal :80' },
    { id: 'ollama', label: 'Ollama', port: 11434, url: 'http://127.0.0.1:11434/api/tags', note: 'local model' },
    { id: 'airflow', label: 'Airflow', port: 8091, url: 'http://127.0.0.1:8091/api/v2/monitor/health', note: 'WSL2, localhost relay', timeout: 10000 },
    /* 2026-12-24: 192.168.196.128 is Mint's current VMnet position (system_Memory 12);
       the 192.168.108.236 NAT lease is dead again. 6s, not 20s: an absent guest must
       cost the panel six seconds, not twenty — Promise.all waits for the slowest probe,
       and this one was holding /api/ops/status at ~21s every call. */
    { id: 'mint', label: 'Mint VM', port: 8080, get url() { return 'http://' + (mintLeaseIp() || '192.168.196.130') + ':8080/ops.json'; }, note: 'mint whatisthis backend + sessions', timeout: 6000 }
];

/* The boolean is "is this a user unit". Measured 2026-10-28, not assumed:
   api-server/scheduler/triggerer/celery-worker/postgres answer in the SYSTEM scope and
   dag-processor/tunnel in the USER scope. postgres was flagged user, so this panel
   reported "postgres not active" on a healthy box -- the metadata DB Airflow cannot
   run without was up (system unit MainPID 241, listening on :5433) and the page said
   otherwise, which is the exact failure this file exists to prevent, pointing the
   other way. Two postgres units do exist and both name the same pgdata; only the
   system one is enabled, and the user one is the abandoned pg_ctl arrangement. */
const WSL_UNITS = [
    ['airflow-api-server', false], ['airflow-scheduler', false],
    ['airflow-triggerer', false], ['airflow-celery-worker', false],
    ['airflow-dag-processor', true], ['airflow-snapshot', true],
    ['airflow-tunnel', true], ['postgres', false], ['redis-server', false]
];

/* --- the only commands this page may run ---------------------------------------
   Named, not parameterised. A route that took a command from the request body would be
   remote code execution with a form in front of it. Each entry is a fixed script with a
   fixed interpreter and no arguments, so there is nothing to inject into. */
const TOOLS = [
    {
        id: 'status', label: 'Check everything', hint: 'report only, changes nothing',
        script: 'start_all.ps1', args: ['-Status'], timeout: 60000, kind: 'read'
    },
    {
        id: 'startall', label: 'Start everything', hint: 'brings up anything that is down',
        script: 'start_all.ps1', args: [], timeout: 300000, kind: 'write'
    },
    {
        id: 'reap', label: 'Free orphaned model memory', hint: 'kills llama-server whose parent is gone',
        script: 'reap_orphans.ps1', args: [], timeout: 60000, kind: 'write'
    },
    {
        id: 'health', label: 'Full health sweep', hint: 'services, pages, WSL, memory',
        script: '.venv\\Scripts\\python.exe', args: ['wsl_units\\health_all.py'],
        timeout: 300000, kind: 'read'
    },
    {
        id: 'restartportal', label: 'Restart the portal', hint: 'needed after editing server.cjs',
        script: 'chocolate_server\\restart_choco.ps1', args: [], timeout: 120000, kind: 'write'
    },
    {
        id: 'restartairflow', label: 'Restart Airflow', hint: 'stops and starts all WSL units',
        script: 'restart_airflow_wsl.sh', args: [], timeout: 300000, kind: 'write', wsl: true
    },
    {
        id: 'tunnel-restart', label: 'Restart Airflow tunnel', hint: 'cloudflared quick tunnel (user unit), then re-publishes its URL',
        script: '', args: [], timeout: 60000, kind: 'write',
        wslCmd: 'systemctl --user restart airflow-tunnel; sleep 2; systemctl --user is-active airflow-tunnel'
    },
    {
        id: 'smb-doctor', label: 'WSL SMB doctor', hint: 'smbd state, 139/445 listeners, share list via smbclient',
        script: '', args: [], timeout: 90000, kind: 'read',
        wslCmd: 'echo "smbd: $(systemctl is-active smbd)"; ss -tln | grep -E ":139|:445" || echo "no 139/445 listener"; smbclient -L 127.0.0.1 -N -p 139 2>&1 | head -20'
    },
    {
        /* Fixed script, read-only, same route as start_all.ps1: engine version,
           backend process count, the docker-desktop distro and a bounded container
           list. Pressed from /smbd next to the SMB doctor. */
        id: 'docker-doctor', label: 'Docker Desktop doctor', hint: 'engine version, backend processes, docker-desktop distro, containers',
        script: './docker_doctor.ps1', args: [], timeout: 60000, kind: 'read'
    },
    {
        id: 'ops-shift-report', label: 'Push errors / repair work into /shifts', hint: 'collects for real when pressed, then writes a note into today\'s shifts',
        script: '', args: [], timeout: 120000, kind: 'write', shiftReport: true
    },
    /* ThisCode sync tools */
    {
        id: 'thiscode-sync-push', label: 'ThisCode → opencode push', hint: 'sync model, providers, server, shell, permissions, refs, memory',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.post("http://127.0.0.1/thiscode/opencode/sync/push", json={"model":true,"disabledProviders":true,"server":true,"shell":true,"permissions":true,"references":true,"memoryPaths":true}, timeout=60); print(r.json())'], timeout: 90000, kind: 'write'
    },
    {
        id: 'thiscode-sync-pull', label: 'opencode → ThisCode pull', hint: 'sync model preference from opencode',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.post("http://127.0.0.1/thiscode/opencode/sync/pull", timeout=60); print(r.json())'], timeout: 90000, kind: 'write'
    },
    {
        id: 'thiscode-sync-full', label: 'ThisCode ↔ opencode full sync', hint: 'bidirectional sync all fields',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.post("http://127.0.0.1/thiscode/opencode/sync/full", json={"model":true,"disabledProviders":true,"server":true,"shell":true,"permissions":true,"references":true,"memoryPaths":true}, timeout=60); print(r.json())'], timeout: 90000, kind: 'write'
    },
    {
        id: 'thiscode-status', label: 'ThisCode sync status', hint: 'check if ThisCode and opencode configs match',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.get("http://127.0.0.1/thiscode/opencode/status", timeout=30); print(r.json())'], timeout: 60000, kind: 'read'
    },
    /* Airflow DAG tools */
    {
        id: 'airflow-dags-list', label: 'List all Airflow DAGs', hint: 'shows all DAGs with pause state',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\airflow_dags_list.py'], timeout: 60000, kind: 'read'
    },
    {
        id: 'airflow-import-errors', label: 'Check DAG import errors', hint: 'shows DAGs that failed to import',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.get("http://127.0.0.1/api/control/import-errors", timeout=30); print(r.json())'], timeout: 60000, kind: 'read'
    },
    {
        id: 'airflow-trigger-dag', label: 'Trigger DAG (opencode_config_sync)', hint: 'manually trigger the config sync DAG',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.post("http://127.0.0.1/api/control/dag/opencode_config_sync/trigger", timeout=30); print(r.json())'], timeout: 60000, kind: 'write'
    },
    {
        id: 'airflow-clear-import-errors', label: 'Clear import errors', hint: 're-parse DAG folder after fixing import errors',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.post("http://127.0.0.1/api/control/dags/refresh", timeout=30); print(r.json())'], timeout: 60000, kind: 'write'
    },
    {
        id: 'airflow-fix-import-errors', label: 'Auto-fix import errors (dry run)', hint: 'detects and reports real repairs, changes nothing',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\airflow_fix_import_errors.py', '--json'], timeout: 300000, kind: 'read'
    },
    {
        id: 'airflow-apply-import-fix', label: 'Apply import-error fixes', hint: 'backs up then rewrites broken DAG files, re-parses, re-checks',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\airflow_fix_import_errors.py', '--json', '--apply'], timeout: 300000, kind: 'write'
    },
    /* Model tools */
    {
        id: 'models-list', label: 'List all available models', hint: 'shows free and paid models from opencode gateway',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\models_list.py'], timeout: 60000, kind: 'read'
    },
    {
        id: 'models-test-free', label: 'Test free model (minimax-m3.1-flash-free)', hint: 'quick test call to free model',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests, json; r=requests.post("http://127.0.0.1:4098/v1/chat/completions", json={"model":"e2e-merged","messages":[{"role":"user","content":"Reply with exactly: OK"}],"max_tokens":64,"stream":False}, timeout=120); r.raise_for_status(); d=r.json(); m=d.get("e2e_merge") or {}; print(json.dumps({"ok":True,"model":d.get("model"),"reply":str(d.get("choices",[{}])[0].get("message",{}).get("content",""))[:200],"winner":m.get("winner"),"usage":d.get("usage")}, ensure_ascii=False))'], timeout: 180000, kind: 'read'
    },
    {
        id: 'llama-restart', label: 'Restart llama-server (AMD LLM)', hint: 'restarts ROCm llama-server on port 8180',
        script: 'restart_llama.ps1', args: [], timeout: 60000, kind: 'write'
    },
    /* Portal & config tools */
    {
        id: 'portal-health', label: 'Portal health check', hint: 'checks all portal endpoints and page-fix markers',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import requests; r=requests.get("http://127.0.0.1/tools/health", timeout=10); print(r.json())'], timeout: 30000, kind: 'read'
    },
    {
        id: 'config-validate', label: 'Validate all configs', hint: 'checks opencode.json, thiscode config, keys.json',
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import json, os; paths=[os.path.expanduser("~/.config/opencode/opencode.json"),"C:/Users/User/airflow_migration_project/chocolate_server/whatisthis/thiscode/config.json","C:/Users/User/AppData/Local/whatisthis/thiscode/keys.json"]; [print(p, "OK" if os.path.exists(p) else "MISSING") for p in paths]'], timeout: 30000, kind: 'read'
    },
    {
        id: 'fix-dag-imports', label: 'Fix common DAG import issues', hint: 'updates deprecated imports in DAG files',
        script: 'fix_dag_imports.ps1', args: [], timeout: 120000, kind: 'write'
    },
    /* WSL tools */
    {
        id: 'wsl-restart', label: 'Restart WSL (full)', hint: 'wsl --shutdown then restart distro',
        script: 'wsl_restart.ps1', args: [], timeout: 180000, kind: 'write'
    },
    {
        /* The wedge this panel actually hit on 2026-12-15: timed-out probes leave
           wsl.exe clients behind, and once enough of them pile up a NEW session
           cannot attach (WSAETIMEDOUT after ~35 s) while wsl --status and the
           Airflow relay keep answering -- so every unit reads "unknown" on a box
           that is actually healthy. Killing only clients older than 5 minutes
           unwedged it here: probe 35.9 s timeout -> 1.1 s, units active again.
           Operator button, never automatic: an owner shell younger than 5 min
           is untouched. */
        id: 'wsl-unwedge', label: 'Clear stuck wsl.exe (unwedge)', hint: 'kills wsl.exe clients older than 5 min — fixes units reading "unknown"',
        script: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
        args: ['-NoProfile', '-Command',
            "$c=(Get-Date).AddMinutes(-5); $k=0; Get-Process wsl -ErrorAction SilentlyContinue | Where-Object { $_.StartTime -lt $c } | ForEach-Object { Stop-Process -Id $_.Id -Force -ErrorAction SilentlyContinue; $k++ }; Write-Output ('killed stale wsl.exe: '+$k)"],
        timeout: 60000, kind: 'write'
    },
    {
        id: 'wsl-shell', label: 'Run command in WSL', hint: 'executes a fixed command in Ubuntu-26.04',
        script: 'wsl -d Ubuntu-26.04 -e bash -lc "uptime; df -h /; free -h"', args: [], timeout: 60000, kind: 'read', wsl: true
    },
    /* Windows command tools */
    {
        id: 'win-cmd', label: 'Run Windows command', hint: 'executes a fixed PowerShell command',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\win_cmd.py'], timeout: 60000, kind: 'read'
    },
    {
        id: 'port-check', label: 'Check all expected ports', hint: 'tests TCP connectivity to all service ports',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\port_check.py'], timeout: 60000, kind: 'read'
    },
    {
        id: 'shiftbot-scan', label: 'ShiftBot: scan page/file drift', hint: 'drive scan + filename match + internal code validation',
        script: '.venv\\Scripts\\python.exe',
        args: ['-c', "import requests,json; r=requests.post('http://127.0.0.1/api/shiftbot/scan',json={},timeout=180); print(json.dumps(r.json(),ensure_ascii=False,indent=2))"],
        timeout: 200000, kind: 'read'
    },
    /* EUR-Lex (EU law) tools -- reads the CELLAR SPARQL endpoint, never the
       EUR-Lex HTML site, which sits behind an AWS WAF and answers 202/0 bytes.
       Commands are fixed, not parameterised, for the same reason as above. */
    {
        id: 'eurlex-gdpr', label: 'EUR-Lex: GDPR (32016R0679)', hint: 'CELEX lookup, English title + status',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\eurlex_search.py', '--json', 'lookup', '32016R0679'],
        timeout: 120000, kind: 'read'
    },
    {
        id: 'eurlex-ai-act', label: 'EUR-Lex: AI Act (32024R1689)', hint: 'CELEX lookup, English title + status',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\eurlex_search.py', '--json', 'lookup', '32024R1689'],
        timeout: 120000, kind: 'read'
    },
    {
        id: 'eurlex-search-ai', label: 'EUR-Lex: search "artificial intelligence"', hint: 'title search, returns CELEX ids',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\eurlex_search.py', '--json', 'search', 'artificial intelligence', '--limit', '5'],
        timeout: 120000, kind: 'read'
    },
    {
        id: 'eurlex-search-data', label: 'EUR-Lex: search "data protection"', hint: 'title search, returns CELEX ids',
        script: '.venv\\Scripts\\python.exe', args: ['..\\tools\\eurlex_search.py', '--json', 'search', 'data protection', '--limit', '5'],
        timeout: 120000, kind: 'read'
    }
];

const WSL_RESTART = [
    'systemctl restart airflow-{api-server,scheduler,triggerer,celery-worker}',
    'systemctl --user restart airflow-{dag-processor,tunnel}'
].join('; ');

function httpProbe(url, timeoutMs = 6000) {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: timeoutMs }, (res) => {
            let n = 0;
            res.on('data', d => { n += d.length; });
            res.on('end', () => resolve({ ok: res.statusCode === 200, status: res.statusCode, bytes: n }));
        });
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, error: 'timeout' }); });
        req.on('error', e => resolve({ ok: false, status: 0, error: e.code || e.message }));
    });
}

function httpJson(url, timeoutMs = 15000) {
    return new Promise((resolve) => {
        const req = http.get(url, { timeout: timeoutMs }, (res) => {
            let body = '';
            res.on('data', d => { body += d; });
            res.on('end', () => {
                try { resolve({ ok: res.statusCode === 200, status: res.statusCode, json: JSON.parse(body) }); }
                catch (e) { resolve({ ok: false, status: res.statusCode, error: 'bad json' }); }
            });
        });
        req.on('timeout', () => { req.destroy(); resolve({ ok: false, status: 0, error: 'timeout' }); });
        req.on('error', e => resolve({ ok: false, status: 0, error: e.code || e.message }));
    });
}

function tcpProbe(port, timeoutMs = 3000) {
    return new Promise((resolve) => {
        const sock = net.connect(port, '127.0.0.1');
        const done = (ok) => { try { sock.destroy(); } catch (e) {} resolve(ok); };
        sock.setTimeout(timeoutMs);
        sock.once('connect', () => done(true));
        sock.once('timeout', () => done(false));
        sock.once('error', () => done(false));
    });
}

function diskInfo(dir) {
    /* Async with a per-drive timeout: a synchronous statfs on a streaming or
       cloud mount (G: is Google Drive) blocks the whole portal event loop for
       seconds (measured 2026-12-13: cold collect 10.7 s -> 67.8 s after the
       drive list grew). A drive that cannot answer in 2.5 s is reported
       absent, not waited on. */
    return new Promise(resolve => {
        let done = false;
        const finish = v => { if (!done) { done = true; resolve(v); } };
        const timer = setTimeout(() => finish(null), 2500);
        try {
            if (typeof fs.statfs !== 'function') { clearTimeout(timer); return finish(null); }
            fs.statfs(dir, (err, s) => {
                clearTimeout(timer);
                if (err || !s) return finish(null);
                const total = Number(s.blocks) * Number(s.bsize);
                const free = Number(s.bavail) * Number(s.bsize);
                if (!total) return finish(null);
                finish({
                    path: dir,
                    totalGB: Math.round(total / 1073741824 * 10) / 10,
                    freeGB: Math.round(free / 1073741824 * 10) / 10,
                    usedGB: Math.round((total - free) / 1073741824 * 10) / 10
                });
            });
        } catch (e) { clearTimeout(timer); finish(null); }
    });
}

function readTunnel() {
    const candidates = [
        path.join(PROJECT, 'infinity_memory', 'airflow_url.json'),
        'C:\\Users\\User\\airflow_migration_project\\infinity_memory\\airflow_url.json'
    ];
    for (const f of candidates) {
        try {
            const j = JSON.parse(fs.readFileSync(f, 'utf8'));
            if (!j || !j.url) continue;
            const ts = j.ts ? Date.parse(j.ts) : NaN;
            const ageMin = isFinite(ts) ? Math.round((Date.now() - ts) / 60000) : null;
            return { url: String(j.url), source: j.source || '', ts: j.ts || '', ageMin, stale: ageMin !== null && ageMin > 30, file: f };
        } catch (e) { /* next candidate */ }
    }
    return null;
}

function sh(cmd, timeoutMs = 20000) {
    return new Promise((resolve) => {
        exec(cmd, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
            (err, stdout, stderr) => resolve({
                out: String(stdout || '').trim(),
                err: String(stderr || '').trim(),
                code: err ? (err.code === undefined ? 1 : err.code) : 0
            }));
    });
}

/* argv exec, no shell anywhere in between. The wslCmd tools carry their own
   double quotes (echo "smbd: $(...)"), and a cmd.exe command string mangles
   them into "filename syntax is incorrect" (exit 255, measured 2026-12-13 via
   the smb-doctor button) before wsl.exe ever starts. execFile passes the bash
   script as one argv element, so only bash parses it. */
function shFile(file, argv, timeoutMs = 20000) {
    return new Promise((resolve) => {
        execFile(file, argv, { timeout: timeoutMs, windowsHide: true, maxBuffer: 4 * 1024 * 1024 },
            (err, stdout, stderr) => resolve({
                out: String(stdout || '').trim(),
                err: String(stderr || '').trim(),
                code: err ? (err.code === undefined ? 1 : err.code) : 0
            }));
    });
}

/* WSL's `--list` comes back UTF-16LE, every character followed by a NUL. Matching
   that raw for a distro name never succeeds, which is how a panel ends up reporting
   the distro missing while Airflow is answering from inside it. Stripped.

   `--verbose` instead of `--quiet`: still ONE client, but the same reply now carries
   STATE and VERSION per distro as well as the names -- the WSL2 column the /smbd page
   shows, parsed here rather than paid for with a second wsl.exe (2026-12-19). The
   header row (NAME STATE VERSION) fails the digit test and drops out on its own. */
async function wslDistro() {
    const r = await sh('wsl --list --verbose 2>&1');
    const txt = r.out.replace(/\x00/g, '');
    const names = [], info = [];
    txt.split(/\r?\n/).forEach(line => {
        const m = /^\s*\*?\s*(\S+)\s+(\S+)\s+(\d+)\s*$/.exec(line);
        if (m) { names.push(m[1]); info.push({ name: m[1], state: m[2], version: Number(m[3]) }); }
    });
    return { names, info };
}

/* `wsl --version` (WSL / kernel / Windows build) -- the same NUL-stripped UTF-16
   reply shape. null when the fields are not there: a version the box cannot state
   is reported as unknown, never as a zero. */
function parseWslVersion(raw) {
    const txt = String(raw || '').replace(/\x00/g, '');
    const g = (re) => { const m = re.exec(txt); return m ? m[1].trim() : null; };
    const v = {
        wsl: g(/WSL version:\s*(.+)/),
        kernel: g(/Kernel version:\s*(.+)/),
        windows: g(/Windows version:\s*(.+)/)
    };
    return v.wsl ? v : null;
}

async function collect() {
    const services = await Promise.all(SERVICES.map(async (s) => {
        const t0 = Date.now();
        const r = await httpProbe(s.url, s.timeout || 6000);
        return { ...s, up: r.ok, status: r.status, error: r.error || '', ms: Date.now() - t0 };
    }));

    const wslList = await wslDistro();
    const distros = wslList.names;
    const hasWsl = distros.some(d => /Ubuntu/i.test(d));

    let units = [];
    let wslFree = null, wslSwap = null;
    let dagsWin = null, dagsWsl = null;
    let smbd139 = null, smbdState = null, wslSmbShares = null;

    if (hasWsl) {
        /* `; true` at the end: `systemctl is-active` exits 3 for an inactive unit,
           so the script's exit code said "probe failed" whenever ANY unit was down,
           and every unit then reported 'unknown'. 2026-12-13 measured exactly that:
           airflow-tunnel was inactive and the whole list read unknown. The extra two
           lines after the units are the WSL SMB doctor: listening sockets on 139
           (smbd can never bind 445 here - Windows SMB is mirrored onto loopback by
           VirtioProxy, measured) and smbd's own state. */
        /* ONE wsl.exe client for every WSL question (2026-12-13): sequential calls
           stacked their timeouts past 115 s, and four parallel clients wedged a
           busy WSL outright - all probed 'unknown' while a single shell answered
           in seconds (same failure measured 2026-10-28). One client, bash asks
           sequentially inside, markers delimit the sections. */
        const unitCmds = WSL_UNITS.map(([n, user]) =>
            `${user ? 'systemctl --user' : 'systemctl'} is-active ${n} 2>/dev/null`).join('; ');
        const script = 'echo ===UNITS===; ' + unitCmds +
            '; echo ===FREE===; free -m' +
            '; echo ===DAGS===; ls /mnt/c/Users/User/airflow_migration_project/dags/*.py 2>/dev/null | wc -l' +
            '; echo ===SMBD139===; ss -tln 2>/dev/null | grep -c :139' +
            '; echo ===SMBDSTATE===; systemctl is-active smbd 2>/dev/null' +
            '; echo ===SHARES===; testparm -s 2>/dev/null | grep -E "^\\["' +
            '; echo ===END===; true';
        const r = await shFile('wsl', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', script], 45000);
        const all = (r.out || '');
        const sect = (name, next) => {
            const i = all.indexOf('===' + name + '===');
            if (i < 0) return null;
            const start = i + name.length + 6;
            const j = next ? all.indexOf('===' + next + '===', start) : all.length;
            return all.slice(start, j < 0 ? all.length : j);
        };

        /* An unanswered probe is not a list of dead services. sh() resolves with an
           empty out and a non-zero code when wsl.exe times out, and the old code mapped
           those blank lines onto the unit list -- every unit reported "not active" while
           all of them were up. Measured 2026-10-28: a pile of orphaned wsl.exe clients
           slowed WSL enough to trip the 30s timeout, and this page showed seven red
           rows on a healthy box. 'unknown' is a third state, meaning "I could not ask",
           which the verdict reports separately from a unit that is actually down. */
        const lines = (sect('UNITS', 'FREE') || '').split(/\r?\n/).map(s => s.trim()).filter(s => s !== '');
        const probeOk = lines.length >= WSL_UNITS.length;
        units = WSL_UNITS.map(([name, user], i) => ({
            name, user, state: probeOk ? (lines[i] || '') : 'unknown'
        }));
        if (probeOk) {
            const n139 = parseInt((sect('SMBD139', 'SMBDSTATE') || '').trim(), 10);
            smbd139 = isFinite(n139) ? n139 : null;
            smbdState = ((sect('SMBDSTATE', 'SHARES') || '').trim().split(/\r?\n/)[0] || '') || null;
            const shLines = (sect('SHARES', 'END') || '').split(/\r?\n/)
                .map(s => s.trim().replace(/^\[|\]$/g, '')).filter(Boolean);
            wslSmbShares = shLines.length ? shLines : null;
        }

        const mem = { out: sect('FREE', 'DAGS') || '' };
        const m = /Mem:\s+(\d+)\s+(\d+)\s+(\d+).*?(\d+)/.exec(mem.out);
        const s2 = /Swap:\s+(\d+)\s+(\d+)/.exec(mem.out);
        if (m) wslFree = { total: +m[1], used: +m[2], free: +m[3], available: +m[4] };
        if (s2) wslSwap = { total: +s2[1], used: +s2[2] };

        /* The two counts that disagree when the mount is broken, and comparing them is
           the whole check. Windows lists the files; WSL lists what Airflow can actually
           open. They matched 14 to 14 when things were fine, and 14 to 0 when the 9p
           mount wedged -- which looks, from Airflow alone, exactly like a deleted folder.

           A count of "0" is a real answer and still means the mount is broken. No answer
           at all is different: on a timeout this used to become an empty string, which
           compared unequal to every Windows count and lit the same alarm. Null means the
           question was not answered, and the verdict stays silent about the mount. */
        const d = { out: sect('DAGS', 'SMBD139') || '' };
        const dOut = (d.out || '').trim();
        dagsWsl = (d.out && /^\d+$/.test(dOut)) ? dOut : null;
    }

    try {
        const dir = path.join(PROJECT, 'dags');
        dagsWin = fs.readdirSync(dir).filter(f => f.endsWith('.py')).length;
    } catch (e) { dagsWin = null; }

    /* Host memory, via PowerShell. Asked in one call rather than several because each
       one costs a process spawn on a machine that is short of memory.

       Two raw KB integers joined by a space, and nothing else. The old line built the
       string as `Round($x/1MB,1)+' '+$x+' '+$y`, which PowerShell does not concatenate:
       the left operand of the first + is a Double, so `' '` is coerced to 0 and every
       `+` becomes arithmetic. The endpoint answered one number that was the sum
       freeGB+freeKB+totalKB (measured: 17493908.9 = 0.9+956848+16537060), the page's
       /\d+\s+\d+/ found no second number, and the Windows host bar was missing from
       /ops for that reason alone.

       [char]32 instead of ' ' and no quotes at all in the expression survive the trip
       through cmd.exe; rounding happens in Node, where the locale is not in play. */
    /* Host memory, orphan runners and the Windows SMB share list in parallel: three
       PowerShell spawns used to run back to back and the whole status endpoint took
       30-90 s when WSL was busy. Parallel is safe - independent questions. */
    /* Host memory, orphan runners, the Windows SMB share list, Docker Desktop,
       `wsl --version` and the Docker engine in parallel: independent questions, one
       batch. `wsl --version` is a service query rather than a distro session (it
       answered even on 2026-12-19 while sessions timed out), and it runs AFTER the
       single session client above, so no extra wsl.exe is left stacked against a busy
       WSL. The docker engine probe fails fast when the engine is down (~778 ms when
       up, measured 2026-12-19). */
    const [mem, orphans, winSharesR, dockerBackendsR, wslVerR, dockerEngR] = await Promise.all([
        sh(
            'powershell -NoProfile -Command ' +
            '"$o=Get-CimInstance Win32_OperatingSystem; ' +
            '(@($o.FreePhysicalMemory, $o.TotalVisibleMemorySize)) -join [char]32"', 25000),
        /* Anything holding memory whose parent process is gone. This is not a hypothetical:
           two of them held 12 GB on 2026-09-30 and every status page was green. */
        sh('powershell -NoProfile -Command ' +
            '"Get-CimInstance Win32_Process -Filter \\"Name LIKE \'%llama-server%\'\\" ' +
            '| Where-Object { -not (Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue) } ' +
            '| ForEach-Object { $p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; ' +
            '\"$($_.ProcessId):$([math]::Round($p.PrivateMemorySize64/1GB,2))\" }"', 25000),
        sh('powershell -NoProfile -Command ' +
            '"(Get-SmbShare | ForEach-Object { $_.Name }) -join \',\'"', 25000)
            .catch(() => ({ out: '' })),
        /* Docker Desktop's own processes. There is no com.docker.service on this box
           (measured 2026-12-19: Get-Service finds nothing while Docker runs fine), so
           a service check would read "missing" on a healthy machine -- the backend
           process count is the honest Windows-side signal. */
        sh('powershell -NoProfile -Command ' +
            '"(@(Get-Process com.docker.backend -ErrorAction SilentlyContinue)).Count"', 15000)
            .catch(() => ({ out: '' })),
        sh('wsl --version 2>&1', 15000).catch(() => ({ out: '' })),
        sh('docker version --format "{{.Server.Version}}" 2>&1', 12000)
            .catch(() => ({ out: '' }))
    ]);

    const orphanIds = (orphans.out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
    const winShares = (winSharesR.out || '').split(',').map(s => s.trim())
        .filter(s => s && !s.endsWith('$'));
    const smb445 = await tcpProbe(445, 3000);

    /* Docker Desktop, deployOut-style: ok / measured / source / note. ok has three
       states on purpose -- true = engine answered, false = the CLI ran and the engine
       did not (a real measurement), null = could not ask (CLI missing, empty output).
       Only a measured false reaches the verdict below. */
    const engOut = String(dockerEngR.out || '').trim();
    const engOk = dockerEngR.code === 0 && /^\d[\w.\-+]*$/.test(engOut);
    let dockerOk = null;
    if (engOk) dockerOk = true;
    else if (dockerEngR.code !== 0 && engOut && !/not recognized|not found/i.test(engOut)) dockerOk = false;
    const backendsN = parseInt(String(dockerBackendsR.out || '').trim(), 10);
    const docker = {
        ok: dockerOk,
        engine: engOk ? engOut : null,
        backends: isFinite(backendsN) ? backendsN : null,
        source: 'docker CLI (engine) + Get-Process com.docker.backend',
        note: 'no com.docker.service exists on this box (measured 2026-12-19) - health = engine answers + backend processes'
    };
    const wslVersion = parseWslVersion(wslVerR.out);
    /* Every drive letter that answers within the per-drive timeout, not a
       hand-picked four: a full drive nobody listed (G: measured at 0 GB free
       on 2026-12-13) failed writes while the panel showed only C/F/D/K. */
    const disks = (await Promise.all('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(l => diskInfo(l + ':\\')))).filter(Boolean);

    /* DAG import errors, counted from Airflow itself. null = could not ask. */
    let importErrors = null;
    const ie = await httpJson('http://127.0.0.1:8091/api/v2/importErrors', 12000);
    if (ie.ok && ie.json) {
        if (typeof ie.json.total_entries === 'number') importErrors = ie.json.total_entries;
        else if (Array.isArray(ie.json.import_errors)) importErrors = ie.json.import_errors.length;
    }

    /* The two KB integers, or null when the answer was not two numbers. The page reads
       `hostMem`; `hostMemRaw` stays a two-number MB string because that is what every
       copy of ops.html already parses, and the page must not depend on this module
       being redeployed in the same instant. Units are MB because the WSL bars come from
       `free -m` and gb() divides by 1024 -- one unit for the whole memory section. */
    const kb = (mem.out || '').split(/\s+/).filter(Boolean).map(Number);
    const hostMem = (kb.length === 2 && kb.every(Number.isFinite) && kb[1] > 0) ? {
        availKB: kb[0], totalKB: kb[1],
        availMB: Math.round(kb[0] / 1024 * 10) / 10,
        totalMB: Math.round(kb[1] / 1024 * 10) / 10,
        usedMB: Math.round((kb[1] - kb[0]) / 1024 * 10) / 10
    } : null;

    return {
        at: Date.now(),
        services,
        units,
        wsl: {
            distros, distroInfo: wslList.info, up: hasWsl,
            mem: wslFree, swap: wslSwap, version: wslVersion
        },
        docker,
        /* agree is null, not false, when either side could not be counted: "we do not
           know" is a different statement from "these disagree", and only the second one
           is evidence of a broken mount. */
        dags: {
            windows: dagsWin, wsl: dagsWsl,
            agree: (dagsWin !== null && dagsWsl !== null) ? (String(dagsWsl) === String(dagsWin)) : null
        },
        hostMem,
        hostMemRaw: hostMem ? (hostMem.availMB + ' ' + hostMem.totalMB) : '',
        orphanRunners: orphanIds,
        disks,
        smb: {
            windows: { port445: smb445, shares: winShares },
            wsl: { state: smbdState, listening139: smbd139, shares: wslSmbShares }
        },
        tunnel: readTunnel(),
        airflow: { importErrors },
        tools: TOOLS.map(t => ({ id: t.id, label: t.label, hint: t.hint, kind: t.kind }))
    };
}

/* Single-flight + short cache (2026-12-13): /ops polls every 20 s and collect()
   spawns PowerShell and wsl.exe clients; overlapping collects pile those clients
   up until WSL stops answering and every unit reads 'unknown' - measured while
   fixing this panel (isolated collect: 7 s, all active; through the polling page:
   51 s, all unknown). One flight at a time, reused for 60 s (?fresh=1 bypasses on
   manual refresh): the page polls every 20 s, so a 15 s cache expired just before
   each poll and every cycle paid a full collect anyway (measured 2026-12-13:
   19-50 s per hit; a 25 s cache still paid a 34 s cold hit every other poll). */
let _inflight = null, _cache = null, _cacheAt = 0;
function collectShared(force) {
    if (!force && _cache && Date.now() - _cacheAt < 60000) return Promise.resolve(_cache);
    if (_inflight) return _inflight;
    _inflight = collect().then(d => {
        /* Never cache a collect in which every service failed, including the
           portal's own self-probe: measured 2026-12-13 at boot, when the warm-up
           collect ran against a still-loading event loop, all six probes timed
           out together and the 60 s cache then served that fiction for a minute.
           A partial answer caches normally; retry on the next hit instead. */
        const allDown = d.services && d.services.length > 0 && d.services.every(s => !s.up);
        if (!allDown) { _cache = d; _cacheAt = Date.now(); }
        _inflight = null;
        return d;
    }).catch(e => { _inflight = null; throw e; });
    return _inflight;
}

/* Verdict first, because a panel that lists twelve green rows and one red one in
   alphabetical order has made the reader do the arithmetic. */
function verdict(d) {
    const down = d.services.filter(s => !s.up);
    /* 'unknown' is not 'down'. A unit whose state we could not read is reported on its
       own, so a red row always means the thing is actually down. */
    const badUnits = d.units.filter(u => u.state !== 'active' && u.state !== 'unknown');
    const unknownUnits = d.units.filter(u => u.state === 'unknown');
    const problems = [];
    if (down.length) problems.push(down.map(s => s.label).join(', ') + ' not answering');
    if (badUnits.length) problems.push(badUnits.map(u => u.name).join(', ') + ' not active');
    if (unknownUnits.length) {
        problems.push(`could not read state of ${unknownUnits.map(u => u.name).join(', ')} (WSL probe did not answer — not evidence they are down)`);
    }
    /* agree===false means both counts landed and differ. agree===null means one side
       could not be counted, and that must not be reported as a broken /mnt/c mount. */
    if (d.wsl.up && d.dags.agree === false) {
        problems.push(`dags folder disagrees: windows sees ${d.dags.windows}, WSL sees ${d.dags.wsl} — the /mnt/c mount is broken, Airflow cannot read any DAG`);
    }
    if (d.orphanRunners.length) problems.push(d.orphanRunners.length + ' orphaned model runner(s) holding memory');
    /* Tunnel published URL going stale means cloudflared is up but the publisher is
       not writing (measured 2026-12-13: Permission denied on the old /mnt/c path). */
    if (!d.tunnel) problems.push('airflow tunnel URL not published (no airflow_url.json)');
    else if (d.tunnel.stale) problems.push('airflow tunnel URL stale (' + d.tunnel.ageMin + ' min old) - publisher may be failing to write');
    /* WSL smbd lives on 139 only (445 belongs to Windows via VirtioProxy loopback mirror). */
    if (d.wsl && d.wsl.up && d.smb && d.smb.wsl && d.smb.wsl.listening139 === 0) {
        problems.push('WSL smbd not listening on 139');
    }
    if (d.smb && d.smb.windows && d.smb.windows.port445 === false) {
        problems.push('Windows SMB server (445) not answering');
    }
    /* Docker Desktop: only a MEASURED failure verdicts (ok === false). ok === null
       means the probe could not ask, and "I could not ask" is not "it is down". */
    if (d.docker && d.docker.ok === false) {
        problems.push('Docker Desktop engine not answering' +
            (d.docker.backends ? '' : ' (no com.docker.backend processes either)'));
    }
    if (d.airflow && typeof d.airflow.importErrors === 'number' && d.airflow.importErrors > 0) {
        problems.push(d.airflow.importErrors + ' DAG import error(s)');
    }
    (d.disks || []).forEach(dk => {
        /* G: is a Google Drive streaming mount, not a fixed disk: statfs reports
           0 GB free by construction (measured 2026-12-13, root shows "My Drive").
           It stays in the disk list for visibility but never verdicts. */
        if (dk.path && dk.path.toUpperCase() === 'G:\\') return;
        /* A drive with totalGB 0 has no media (an empty card reader / CD slot:
           M:\ measured 0/0 on 2026-12-15 and verdicted "nearly full" every
           cycle). No media is not a full disk -- skip it entirely. */
        if (!dk.totalGB) return;
        const lim = dk.path && dk.path.toUpperCase().startsWith('C:') ? 8 : 20;
        if (dk.freeGB < lim) problems.push(dk.path + ' nearly full (' + dk.freeGB + ' GB free)');
    });
    if (d.hostMem && d.hostMem.availMB < 512) {
        problems.push('Windows host memory critically low (' + d.hostMem.availMB + ' MB available)');
    }
    return { ok: problems.length === 0, problems };
}

function registerOps(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const prefix = o.prefix || '/api/ops';
    const appendNote = (o && o.appendNote) || null;
    const shiftOf = (o && o.shiftOf) || null;
    const pushShiftNotification = (o && o.pushShiftNotification) || null;

    /* The error values of a full check, written into today's shift so /shifts
       carries what was wrong and what to repair - not just a green panel.
       Dedupe is the caller's job (the button); each press is a dated record. */
    async function reportToShift() {
        if (!appendNote || !shiftOf) {
            return { ok: false, error: 'shift writer not wired (registerOps needs appendNote + shiftOf from truth/index.cjs)' };
        }
        const data = await collect();
        const v = verdict(data);
        const bucket = shiftOf(Date.now());
        const gb = (n) => (n === null || n === undefined ? '?' : Math.round(n * 10) / 10);
        const lines = [];
        lines.push('OPS check ' + new Date().toISOString() + ' - verdict: ' + (v.ok ? 'OK' : v.problems.length + ' problem(s)'));
        v.problems.forEach(p => lines.push('- ' + p));
        const downSvc = data.services.filter(s => !s.up).map(s => s.label + ':' + s.port);
        if (downSvc.length) lines.push('services down: ' + downSvc.join(', '));
        const badU = data.units.filter(u => u.state !== 'active' && u.state !== 'unknown').map(u => u.name + '=' + u.state);
        if (badU.length) lines.push('units not active: ' + badU.join(', '));
        lines.push('mem host avail ' + (data.hostMem ? gb(data.hostMem.availMB / 1024) : '?') + ' GB / total ' +
            (data.hostMem ? gb(data.hostMem.totalMB / 1024) : '?') + ' GB; WSL avail ' +
            (data.wsl && data.wsl.mem ? gb(data.wsl.mem.available / 1024) : '?') + ' GB');
        (data.disks || []).forEach(dk => lines.push('disk ' + dk.path + ' free ' + dk.freeGB + ' GB / ' + dk.totalGB + ' GB'));
        lines.push('smb windows445=' + (data.smb && data.smb.windows ? data.smb.windows.port445 : '?') +
            ' shares=' + (data.smb && data.smb.windows ? data.smb.windows.shares.join(',') : '?') +
            '; wsl smbd=' + ((data.smb && data.smb.wsl && data.smb.wsl.state) || '?') +
            ' 139listeners=' + ((data.smb && data.smb.wsl && data.smb.wsl.listening139) ?? '?'));
        lines.push('docker engine=' + ((data.docker && data.docker.engine) ||
            (data.docker && data.docker.ok === false ? 'DOWN' : '?')) +
            ' backends=' + ((data.docker && data.docker.backends) ?? '?') +
            '; wsl=' + ((data.wsl && data.wsl.version && data.wsl.version.wsl) || '?') +
            ' kernel=' + ((data.wsl && data.wsl.version && data.wsl.version.kernel) || '?'));
        lines.push('tunnel: ' + (data.tunnel ? data.tunnel.url + ' (age ' + data.tunnel.ageMin + ' min)' : 'NOT PUBLISHED'));
        lines.push('airflow importErrors: ' + (data.airflow ? data.airflow.importErrors : '?'));
        const text = lines.join('\n');
        const entry = appendNote(bucket.date, bucket.shift, 'ops-check', text, {
            source: 'ops', actor: 'portal-ops',
            meta: { ok: v.ok, problems: v.problems, at: data.at }
        });
        if (!v.ok && pushShiftNotification) {
            try {
                pushShiftNotification({
                    type: 'ops-check', kind: 'ops-check',
                    title: 'OPS พบปัญหา ' + v.problems.length + ' จุด',
                    body: v.problems.join(' | ').slice(0, 900),
                    date: bucket.date, shift: bucket.shift, window: bucket.window || null, manual: true
                });
            } catch (e) { /* notification must not fail the report */ }
        }
        return { ok: true, date: bucket.date, shift: bucket.shift, problems: v.problems, entry: { t: entry.t, kind: entry.kind } };
    }

    app.get(prefix + '/status', fileAuth, async (req, res) => {
        try {
            const data = await collectShared(String((req.query && req.query.fresh) || '') === '1');
            res.json(Object.assign({ ok: true }, data, { verdict: verdict(data) }));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/shift-report', fileAuth, async (req, res) => {
        try {
            const r = await reportToShift();
            res.status(r.ok ? 200 : 500).json(r);
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/run', fileAuth, (req, res) => {
        const id = String((req.body || {}).tool || '');
        const tool = TOOLS.find(t => t.id === id);
        if (!tool) {
            return res.status(400).json({ ok: false, error: 'no such tool: ' + id });
        }
        if (tool.shiftReport) {
            const startedSR = Date.now();
            return reportToShift().then(r => {
                res.status(r.ok ? 200 : 500).json({
                    ok: r.ok, tool: tool.id, label: tool.label, exitCode: r.ok ? 0 : 1,
                    ms: Date.now() - startedSR,
                    output: r.ok
                        ? ('บันทึกเข้า /shifts แล้ว: date=' + r.date + ' shift=' + r.shift + '\n' +
                           (r.problems.length ? r.problems.map(p => '- ' + p).join('\n') : 'ไม่พบปัญหา — ทุกอย่างทำงาน'))
                        : '',
                    error: r.ok ? null : (r.error || 'shift report failed'),
                    note: r.ok ? 'ดูได้ที่ /shifts (วันนี้ กะ ' + r.shift + ')' : null
                });
            }).catch(e => res.status(500).json({ ok: false, tool: tool.id, error: e.message }));
        }
        const started = Date.now();
        
        /* Build command: handle .ps1 scripts, direct executables, and PATH-resolved commands */
        const scriptPath = tool.script;
        const isPs1 = scriptPath.endsWith('.ps1');
        const isAbsoluteOrRelative = scriptPath.includes('/') || scriptPath.includes('\\') || scriptPath.startsWith('.');
        const fullScript = isAbsoluteOrRelative ? path.join(PROJECT, scriptPath) : scriptPath;
        const args = tool.args || [];
        let cmd;
        let runPromise = null;
        if (tool.wslCmd) {
            runPromise = shFile('wsl', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', String(tool.wslCmd)], tool.timeout);
            cmd = 'wsl (argv, no shell)';
        } else if (tool.wsl) {
            runPromise = shFile('wsl', ['-d', 'Ubuntu-26.04', '-e', 'bash', '-lc', WSL_RESTART], tool.timeout);
            cmd = 'wsl (argv, no shell)';
        } else if (isPs1) {
            cmd = `powershell -NoProfile -ExecutionPolicy Bypass -File "${fullScript}" ${args.join(' ')}`;
        } else if (isAbsoluteOrRelative) {
            /* Executable with path (e.g., .venv\Scripts\python.exe) */
            cmd = `"${fullScript}" ${args.map(a => `"${a.replace(/"/g, '\\"')}"`).join(' ')}`;
        } else {
            /* PATH-resolved command (e.g., powershell, wsl) - don't quote the command name */
            cmd = `${fullScript} ${args.join(' ')}`;
        }

        console.log('[ops] Running tool:', tool.id, 'cmd:', cmd);

        (runPromise || sh(cmd, tool.timeout)).then((r) => {
            console.log('[ops] Tool result:', tool.id, 'exitCode:', r.code, 'ms:', Date.now() - started);
            res.json({
                ok: r.code === 0, tool: tool.id, label: tool.label,
                exitCode: r.code, ms: Date.now() - started,
                output: (r.out || '').split(/\r?\n/).slice(-40).join('\n'),
                error: r.err ? r.err.split(/\r?\n/).slice(-12).join('\n') : null,
                note: tool.kind === 'write'
                    ? 'If a service was restarted it needs a moment; press Refresh to see it come up.'
                    : null
            });
        }).catch((e) => {
            console.error('[ops] Tool error:', tool.id, e.message);
            res.status(500).json({ ok: false, tool: tool.id, error: e.message });
        });
    });

    /* The page itself. Registered here rather than as a bare sendFile so that the module
       and the page cannot drift apart: the page is served from next to this file, and
       if it is missing the response says which path was looked in. */
    app.get('/ops', fileAuth, (req, res) => {
        const f = path.join(__dirname, 'ops.html');
        if (fs.existsSync(f)) return res.sendFile(f);
        res.status(404).send('ops.html not found at ' + f);
    });
    app.get('/api/ops', (req, res) => res.redirect(302, '/ops'));

    /* SMB circuit page, served from next to this file like /ops above. */
    app.get('/smbd', fileAuth, (req, res) => {
        const f = path.join(__dirname, 'smbd.html');
        if (fs.existsSync(f)) return res.sendFile(f);
        res.status(404).send('smbd.html not found at ' + f);
    });

    /* Mint's whatisthis /ops.json, proxied server-side so the Windows /ops page
       shows the Mint backend without a cross-origin browser fetch. The Mint
       /ops page itself is retired after this zone is verified (owner request
       2026-12-13); the JSON remains the data source. 5 s cache: the Mint page
       polls at 5 s when open, this zone reads on open/refresh only. */
    let mintOpsCache = null;
    app.get('/api/ops/mint', fileAuth, async (req, res) => {
        if (mintOpsCache && Date.now() - mintOpsCache.at < 5000) return res.json(mintOpsCache.data);
        try {
            /* Same live address as the SERVICES probe above (2026-12-24); 8s so an
               absent guest answers 502 instead of pinning the zone for 30s. */
            const r = await fetch('http://' + (mintLeaseIp() || '192.168.196.130') + ':8080/ops.json', { signal: AbortSignal.timeout(8000) });
            if (!r.ok) return res.status(502).json({ ok: false, error: 'mint ops.json HTTP ' + r.status });
            const data = await r.json();
            mintOpsCache = { at: Date.now(), data };
            return res.json(data);
        } catch (e) {
            return res.status(502).json({ ok: false, error: e.message });
        }
    });

    /* Pre-warm the status cache shortly after boot so the first page open is a
       cache hit, not a 10-60 s cold collect (measured 2026-12-13). Delayed 40 s:
       the portal needs ~40 s to load its indexes, and a collect started inside
       that window probes against a saturated event loop and caches nonsense
       (all services down). Fire-and-forget: failure leaves the lazy path. */
    const warmTimer = setTimeout(() => { collectShared().catch(() => {}); }, 40000);
    if (warmTimer.unref) warmTimer.unref();
}

module.exports = { registerOps, collect, verdict, SERVICES, TOOLS };
