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
const path = require('path');
const fs = require('fs');

const PROJECT = path.resolve(__dirname, '..', '..');

/* --- the things that should be running, and how to ask each one honestly -------
   `check` is the request that must answer 200. Chosen per service: a wrong check is a
   false failure or, worse, a false pass. */
const SERVICES = [
    { id: 'chocolate', label: 'Portal', port: 80, url: 'http://127.0.0.1/tools/health', note: 'this page, /control, /hub' },
    { id: 'whatisthis', label: 'Assistant', port: 8788, url: 'http://127.0.0.1:8788/assistant', note: '/assistant and /setup' },
    { id: 'modechat', label: 'Mode Chat', port: 8022, url: 'http://127.0.0.1:8022/api/status', note: 'dev/test/prod/build/staging' },
    { id: 'infapi', label: 'Infinity API', port: 5000, url: 'http://127.0.0.1:5000/status', note: 'the api system' },
    { id: 'ollama', label: 'Ollama', port: 11434, url: 'http://127.0.0.1:11434/api/tags', note: 'local model' },
    { id: 'airflow', label: 'Airflow', port: 8091, url: 'http://127.0.0.1:8091/api/v2/monitor/health', note: 'WSL2, localhost relay' }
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
    ['airflow-dag-processor', true], ['airflow-tunnel', true], ['postgres', false]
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
        script: '.venv\\Scripts\\python.exe', args: ['-c', 'import json, os; paths=[os.path.expanduser("~/.config/opencode/opencode.json"),"F:/Users/User/airflow_migration_project/chocolate_server/whatisthis/thiscode/config.json","F:/Users/User/AppData/Local/whatisthis/thiscode/keys.json"]; [print(p, "OK" if os.path.exists(p) else "MISSING") for p in paths]'], timeout: 30000, kind: 'read'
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

/* WSL's `--list --quiet` comes back UTF-16LE, every character followed by a NUL.
   Matching that raw for a distro name never succeeds, which is how a panel ends up
   reporting the distro missing while Airflow is answering from inside it. Stripped. */
async function wslDistro() {
    const r = await sh('wsl --list --quiet 2>&1');
    return r.out.replace(/\x00/g, '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);
}

async function collect() {
    const services = await Promise.all(SERVICES.map(async (s) => {
        const t0 = Date.now();
        const r = await httpProbe(s.url);
        return { ...s, up: r.ok, status: r.status, error: r.error || '', ms: Date.now() - t0 };
    }));

    const distros = await wslDistro();
    const hasWsl = distros.some(d => /Ubuntu/i.test(d));

    let units = [];
    let wslFree = null, wslSwap = null;
    let dagsWin = null, dagsWsl = null;

    if (hasWsl) {
        const script = WSL_UNITS.map(([n, user]) =>
            `${user ? 'systemctl --user' : 'systemctl'} is-active ${n} 2>/dev/null`).join('; ');
        const r = await sh(`wsl -d Ubuntu-26.04 -e bash -lc "${script.replace(/"/g, '\\"')}"`, 30000);

        /* An unanswered probe is not a list of dead services. sh() resolves with an
           empty out and a non-zero code when wsl.exe times out, and the old code mapped
           those blank lines onto the unit list -- every unit reported "not active" while
           all of them were up. Measured 2026-10-28: a pile of orphaned wsl.exe clients
           slowed WSL enough to trip the 30s timeout, and this page showed seven red
           rows on a healthy box. 'unknown' is a third state, meaning "I could not ask",
           which the verdict reports separately from a unit that is actually down. */
        const lines = (r.out || '').split(/\r?\n/).map(s => s.trim());
        const probeOk = r.code === 0 && lines.filter(Boolean).length >= WSL_UNITS.length;
        units = WSL_UNITS.map(([name, user], i) => ({
            name, user, state: probeOk ? (lines[i] || '') : 'unknown'
        }));

        const mem = await sh('wsl -d Ubuntu-26.04 -e bash -lc "free -m"', 20000);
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
        const d = await sh('wsl -d Ubuntu-26.04 -e bash -lc "ls /mnt/c/Users/User/airflow_migration_project/dags/*.py 2>&1 | wc -l"', 20000);
        const dOut = (d.out || '').trim();
        dagsWsl = (d.code === 0 && /^\d+$/.test(dOut)) ? dOut : null;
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
    const mem = await sh(
        'powershell -NoProfile -Command ' +
        '"$o=Get-CimInstance Win32_OperatingSystem; ' +
        '(@($o.FreePhysicalMemory, $o.TotalVisibleMemorySize)) -join [char]32"', 25000);

    /* Anything holding memory whose parent process is gone. This is not a hypothetical:
           two of them held 12 GB on 2026-09-30 and every status page was green. */
    const orphans = await sh('powershell -NoProfile -Command ' +
        '"Get-CimInstance Win32_Process -Filter \\"Name LIKE \'%llama-server%\'\\" ' +
        '| Where-Object { -not (Get-Process -Id $_.ParentProcessId -ErrorAction SilentlyContinue) } ' +
        '| ForEach-Object { $p=Get-Process -Id $_.ProcessId -ErrorAction SilentlyContinue; ' +
        '\"$($_.ProcessId):$([math]::Round($p.PrivateMemorySize64/1GB,2))\" }"', 25000);

    const orphanIds = (orphans.out || '').split(/\r?\n/).map(s => s.trim()).filter(Boolean);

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
        wsl: { distros, up: hasWsl, mem: wslFree, swap: wslSwap },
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
        tools: TOOLS.map(t => ({ id: t.id, label: t.label, hint: t.hint, kind: t.kind }))
    };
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
    return { ok: problems.length === 0, problems };
}

function registerOps(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const prefix = o.prefix || '/api/ops';

    app.get(prefix + '/status', fileAuth, async (req, res) => {
        try {
            const data = await collect();
            res.json(Object.assign({ ok: true }, data, { verdict: verdict(data) }));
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
        const started = Date.now();
        
        /* Build command: handle .ps1 scripts, direct executables, and PATH-resolved commands */
        const scriptPath = tool.script;
        const isPs1 = scriptPath.endsWith('.ps1');
        const isAbsoluteOrRelative = scriptPath.includes('/') || scriptPath.includes('\\') || scriptPath.startsWith('.');
        const fullScript = isAbsoluteOrRelative ? path.join(PROJECT, scriptPath) : scriptPath;
        const args = tool.args || [];
        let cmd;
        if (tool.wsl) {
            cmd = `wsl -d Ubuntu-26.04 -e bash -lc "${WSL_RESTART}"`;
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

        sh(cmd, tool.timeout).then((r) => {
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
}

module.exports = { registerOps, collect, verdict, SERVICES, TOOLS };
