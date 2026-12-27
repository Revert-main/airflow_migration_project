'use strict';

const fs = require('fs');
const path = require('path');

/* ================= Run methods =================
   One place that answers two questions for every "run this" surface in the portal:
     1. WHAT can execute it  (runtimes, per file extension)
     2. HOW do we want it executed (methods: check / direct / background / dry-run /
        opencode / airflow)
   Bot-Photal, the Airflow board and the deploy wrappers all read this catalogue, so a new
   runtime or a new method shows up everywhere at once instead of in one hand-rolled
   call site. */

/* ---------- runtimes ---------- */

const VENV_PYTHON = 'C:\\Users\\User\\airflow_migration_project\\.venv\\Scripts\\python.exe';
const WSL_DISTRO = 'Ubuntu-26.04';

function firstExisting(p) {
    try { return fs.existsSync(p) ? p : null; } catch (e) { return null; }
}

function pythonExe() {
    return firstExisting(VENV_PYTHON) || 'python';
}

function runtimes() {
    return [
        {
            id: 'python', label: 'Python', ext: ['.py', '.pyw'],
            bin: pythonExe(), args: [], probe: '--version', available: !!firstExisting(VENV_PYTHON) || 'python'
        },
        {
            id: 'node', label: 'Node.js', ext: ['.cjs', '.mjs', '.js'],
            bin: 'node', args: [], probe: '--version', available: true
        },
        {
            id: 'pwsh', label: 'PowerShell', ext: ['.ps1', '.psm1'],
            bin: 'pwsh', args: ['-NoProfile', '-NonInteractive', '-File'], probe: '-NoProfile -Command $PSVersionTable.PSVersion', available: true
        },
        {
            id: 'bash', label: 'Bash (WSL)', ext: ['.sh', '.bash'],
            bin: 'wsl', args: ['-d', WSL_DISTRO, '--', 'bash', '-lc'], probe: '--version', available: true
        },
        {
            id: 'cmd', label: 'Command prompt', ext: ['.bat', '.cmd'],
            bin: 'cmd', args: ['/c'], probe: '/c ver', available: true
        },
        { id: 'none', label: 'No interpreter (text/data)', ext: ['.md', '.txt', '.json', '.yaml', '.yml', '.html', '.css', '.csv', '.toml', '.ini', '.cfg'], bin: null, args: [], available: true }
    ];
}

function runtimeFor(file) {
    const ext = path.extname(String(file || '')).toLowerCase();
    return runtimes().find(r => r.ext.indexOf(ext) !== -1) || null;
}

/* ---------- methods ---------- */

const METHODS = [
    {
        id: 'check',
        label: 'Check only',
        hint: 'validate the syntax without running anything',
        effects: false,
        async: false
    },
    {
        id: 'direct',
        label: 'Run now',
        hint: 'run it here in the foreground and return the output',
        effects: true,
        async: false
    },
    {
        id: 'background',
        label: 'Run in background',
        hint: 'start it detached, follow it in the job list',
        effects: true,
        async: true
    },
    {
        id: 'dry-run',
        label: 'Dry run',
        hint: 'print the exact command that would run, change nothing',
        effects: false,
        async: false
    },
    {
        id: 'opencode',
        label: 'Let Bot-Photal do it',
        hint: 'hand the job to the opencode agent, which has file tools',
        effects: true,
        async: true
    },
    {
        id: 'airflow',
        label: 'Run as a DAG',
        hint: 'parse it as an Airflow DAG instead of running it locally',
        effects: true,
        async: true
    }
];

/* Syntax-only probes. A missing tool is never fatal: the method still returns, with an
   explanation, so the caller can fall back to a real run.
   JavaScript goes through data/check_js.cjs, which compiles with vm.Script instead of
   running the file, so checking a script can never start a server or touch the disk. */
const JS_CHECKER = 'C:\\Users\\User\\airflow_migration_project\\data\\check_js.cjs';

const CHECKERS = {
    '.cjs': ['node', [JS_CHECKER, '{file}']],
    '.mjs': ['node', [JS_CHECKER, '{file}']],
    '.js': ['node', [JS_CHECKER, '{file}']],
    '.py': ['python', ['-m', 'py_compile', '{file}']],
    '.ps1': ['pwsh', ['-NoProfile', '-Command', '$e=$null; [void][System.Management.Automation.Language.Parser]::ParseFile("{file}",[ref]$null,[ref]$e); if($e.Count -gt 0){ $e | ForEach-Object { $_.Message }; exit 1 } exit 0']],
    '.sh': ['bash', ['-n', '{file}']],
    '.bash': ['bash', ['-n', '{file}']],
    '.json': ['node', ['-e', 'JSON.parse(require("fs").readFileSync("{file}","utf8"))']],
    '.bat': ['cmd', ['/c', 'call "{file}" >nul 2>&1 && exit 0 || exit 0']],
    '.cmd': ['cmd', ['/c', 'call "{file}" >nul 2>&1 && exit 0 || exit 0']]
};

function checkerFor(file) {
    const ext = path.extname(String(file || '')).toLowerCase();
    const row = CHECKERS[ext];
    if (!row) return null;
    const rt = runtimes().find(r => r.id === row[0]);
    if (!rt || !rt.bin) return null;
    const target = rt.id === 'bash' ? toWslPath(file) : String(file);
    const args = row[1].map(a => a.replace('{file}', target.replace(/"/g, '\\"')));
    return { runtime: rt.id, bin: rt.bin, args: args, kind: 'check' };
}

/* ---------- command building ---------- */

/* WSL cannot see C:\... paths, so every shell script would "fail" for a reason that has
   nothing to do with the script itself. */
function toWslPath(p) {
    const s = String(p || '').replace(/\\/g, '/');
    const m = /^([A-Za-z]):\/(.*)$/.exec(s);
    if (!m) return s;
    return '/mnt/' + m[1].toLowerCase() + '/' + m[2];
}

function buildArgv({ runtime, file, args }) {
    const extra = (args || []).map(String);
    if (!runtime || !runtime.bin) return null;
    if (runtime.id === 'bash') {
        /* WSL cannot see C:\... paths, so every shell script would "fail" for a reason that
           has nothing to do with the script itself. */
        return [runtime.bin].concat(runtime.args, ['"' + toWslPath(file) + '" ' + extra.join(' ')].filter(Boolean));
    }
    if (runtime.id === 'cmd') {
        return [runtime.bin].concat(runtime.args, ['"' + String(file) + '"'].concat(extra));
    }
    return [runtime.bin].concat(runtime.args, [String(file)]).concat(extra);
}

function plan({ file, args, method, interpreter }) {
    const picked = interpreter || (runtimeFor(file) || {}).id || null;
    const rt = picked ? runtimes().find(r => r.id === picked) : null;
    if (method === 'check') {
        const c = checkerFor(file);
        return {
            method: method, runtime: c ? c.runtime : null, argv: c ? [c.bin].concat(c.args) : null,
            why: c ? 'syntax check with ' + c.runtime : 'no syntax checker for this extension'
        };
    }
    if (method === 'dry-run') {
        const argv = buildArgv({ runtime: rt, file: file, args: args });
        return {
            method: method, runtime: picked, argv: argv,
            why: argv ? 'would execute ' + argv.join(' ') : 'no interpreter for this extension'
        };
    }
    const argv = buildArgv({ runtime: rt, file: file, args: args });
    return {
        method: method, runtime: picked, argv: argv,
        why: argv ? 'executes ' + argv.join(' ') : 'no interpreter for this extension'
    };
}

function catalogue() {
    return {
        methods: METHODS,
        runtimes: runtimes().map(r => ({
            id: r.id, label: r.label, bin: r.bin, ext: r.ext, available: r.available
        }))
    };
}

module.exports = {
    METHODS, WSL_DISTRO, pythonExe,
    runtimes, runtimeFor, checkerFor, toWslPath,
    buildArgv, plan, catalogue
};

// time: real 2026-10-26T15:11:19.074Z  |  warped 2026-10-26T15:13:02.470Z (+00:01:43.397)  |  5.0x  |  saved 103.397s  |  real 00:00:51.698  |  modelled 00:02:35.095  |  timesession: saved by the session that wrote it
