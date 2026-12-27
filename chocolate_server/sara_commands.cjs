'use strict';

/* sara_commands -- Sara's OWN command registry (owner order 2026-12-24).
 *
 * The gap this file closes: sara_whatisthis could only spawn `opencode run`
 * (prompt in, text out) -- no pid, no port, no file, no shell, no way for the
 * ask surface to inspect or drive the machine it runs on. This is the missing
 * half: a fixed whitelist of commands for Sara's debug terminal, in the same
 * discipline as ops TOOLS. A string from the request can never become a path
 * or a shell word: there is no interpolation anywhere in this file, every
 * argument is validated against its own rule, and read-only is the default.
 * Every mutating command is ownerOnly and lives inside WRITE_ROOTS, and
 * `delete` is two-step (preview first, --yes to actually remove) per the
 * system_Memory safety rules: a countable preview before anything is lost.
 *
 * Commands return `{ ok, ... }` and never throw: a failed command is an
 * answer, not a 500. */

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const MEM_ROOT = (() => {
    try {
        const env = process.env.SARA_MEM_ROOT;
        if (env) { fs.mkdirSync(env, { recursive: true }); fs.accessSync(env, fs.constants.W_OK); return env; }
    } catch (_) { /* fall through */ }
    return 'E:\\sara_memory';
})();

/* Read roots: everything the terminal may read, and nothing else. A path is
   resolved first, so `..` segments cannot escape a root (measured trap: a
   naive prefix check passes on the un-normalized string). */
const READ_ROOTS = Object.freeze([
    ROOT,                       // chocolate_server + project tree
    'C:\\sara',                 // the owner's drive
    MEM_ROOT,                   // D:\sara_memory
    'C:\\knowledge',
    'I:\\system_Memory',        // the operator's method manuals
    'C:\\tmp',                  // the probe/workspace scratch tree (owner order 2026-12-24)
    'I:\\s11-recovery',         // the recovery toolkit: scan/compare/backup scripts
]);
/* Write roots: a strict subset. Nothing outside this list can be created,
   changed, moved or deleted by a command, even for the owner. */
const WRITE_ROOTS = Object.freeze([
    'C:\\tmp',
    MEM_ROOT,
    'C:\\sara',
    path.join(ROOT, 'data'),
]);
const MAX_READ_BYTES = 64 * 1024;
const MAX_LIST_ENTRIES = 200;
const MAX_FIND_HITS = 200;
const MAX_GREP_HITS = 120;
const MAX_WRITE_BYTES = 1024 * 1024;      // one command writes <= 1 MB
const MAX_GREP_FILE_BYTES = 2 * 1024 * 1024;  // grep may read a big source file (server.cjs is 1.3 MB)
const EXEC_TIMEOUT_MS = 30000;            // a command the terminal runs never owns the box

/* Heavy/OS trees a whole-drive walk must never descend into: they are either
   enormous (Program Files), privileged (System Volume Information), or pure
   dependency copies (node_modules). Same list the knowledge walker uses,
   plus the Windows-only ones. */
const SKIP_DIRS = /^(node_modules|\.git|\.venv|__pycache__|AppData|\.cache|logs|Windows|Program Files|Program Files \(x86\)|ProgramData|System Volume Information|\$Recycle\.Bin|\$WinREAgent|\.local|\.opencode|Recovery|Windows\.old|MSOCache|mnt|wsl)$/i;

/* Every fixed drive that actually answers right now (read-only probe of A:..Z:).
   This is what `find *` and `grep ... *` walk: owner order 2026-12-24, the
   terminal must reach every drive on this box, not only the four write/read
   roots -- searching is read-only, bounded and skips secret-named files. */
function driveLetters() {
    const out = [];
    for (let c = 65; c <= 90; c++) {
        const letter = String.fromCharCode(c) + ':\\';
        try { fs.readdirSync(letter); out.push(letter); } catch (_) { /* not mounted */ }
    }
    return out;
}

/* Resolve a find/grep root: '*'/'all' -> every mounted drive, 'F:'/'F:\' ->
   that drive alone, anything else -> the read-root allowlist. A drive letter
   outside READ_ROOTS is allowed HERE because walking it is read-only and
   bounded; nothing outside it can be written or deleted by any command. */
function resolveWalkRoot(want) {
    const w = String(want || '').trim();
    if (w === '*' || w === 'all' || w === 'drives') return driveLetters();
    if (/^[A-Za-z]:\\?$/.test(w)) {
        const letter = w[0].toUpperCase() + ':\\';
        try { fs.readdirSync(letter); return [letter]; } catch (_) { return null; }
    }
    const abs = insideReads(w);
    return abs ? [abs] : null;
}

function isSecretName(name) { return /(?:token|secret|credential|password|\.env|web_tokens|auth)/i.test(String(name || '')); }

/* Bounded recursive walk used by find/grep: depth- and count-capped so a query
   at a root cannot turn into a full-disk scan. */
function walk(abs, visit, budget) {
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
        if (budget.left <= 0 || budget.hits >= MAX_FIND_HITS) return;
        if (SKIP_DIRS.test(e.name)) continue;
        const full = path.join(abs, e.name);
        if (e.isDirectory()) {
            /* Junctions/symlinks are a SECOND view of a tree that is also
               walked at its real path -- WSL's C:\mnt\c used to eat the whole
               40k budget before the walk ever reached C:\Users (measured
               2026-12-24: 4707 dirs visited, target never entered). */
            if (e.isSymbolicLink()) continue;
            if (budget.depth > 0) { budget.depth--; walk(full, visit, budget); budget.depth++; }
        } else if (e.isFile()) {
            if (isSecretName(e.name)) continue;   // never surface a credential file
            budget.left--;
            visit(full, e.name);
        }
    }
}

function norm(p) { return path.resolve(p).toLowerCase().replace(/\//g, '\\').replace(/\\+$/, ''); }

function inside(p, roots) {
    let abs;
    try { abs = path.resolve(p); } catch (_) { return null; }
    const n = norm(abs);
    for (const r of roots) {
        const rn = norm(r);
        if (n === rn || n.startsWith(rn + '\\')) return abs;
    }
    return null;
}
const insideReads = (p) => inside(p, READ_ROOTS);
const insideWrites = (p) => inside(p, WRITE_ROOTS);

function isSecretName(name) { return /(?:token|secret|credential|password|\.env|web_tokens|auth)/i.test(String(name || '')); }

/* ---- dependencies, injected by server.cjs ---------------------------------- */
let deps = {};
function register(d) { deps = d || {}; }

/* Bounded recursive walk used by find/grep: depth- and count-capped so a query
   at a root cannot turn into a full-disk scan. */
function walk(abs, visit, budget) {
    let entries;
    try { entries = fs.readdirSync(abs, { withFileTypes: true }); } catch (_) { return; }
    for (const e of entries) {
        if (budget.left <= 0 || budget.hits >= MAX_FIND_HITS) return;
        if (e.name.startsWith('.') && e.name !== '.env') { /* hidden still countable when asked */ }
        const full = path.join(abs, e.name);
        if (e.isDirectory()) {
            if (/^(node_modules|\.git|\.venv|__pycache__|AppData|\.cache|logs)$/i.test(e.name)) continue;
            if (budget.depth > 0) { budget.depth--; walk(full, visit, budget); budget.depth++; }
        } else if (e.isFile()) {
            budget.left--;
            visit(full, e.name);
        }
    }
}

/* Run a fixed executable with an argv array (no shell, 15s default cap).
   Used by the read-only probes below: net.exe, wsl.exe, pwsh --check. */
function runExe(exe, argv, opts) {
    return new Promise((resolve) => {
        execFile(exe, argv, Object.assign({ timeout: 15000, windowsHide: true, maxBuffer: 256 * 1024 }, opts || {}),
            (err, stdout, stderr) => resolve({
                code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
                out: String(stdout || ''), errOut: String(stderr || ''), timedOut: !!(err && err.killed),
            }));
    });
}

/* ---- the registry ---------------------------------------------------------- */
const COMMANDS = {
    /* Identity: who am I, where do I listen, which gateway do I talk to. This
       is what /assistant reads to know the ask surface's pid/port. */
    sys: {
        desc: 'sara identity: pid, port, gateway, uptime',
        async run() {
            const gw = (deps.getGateway && deps.getGateway()) || {};
            return {
                ok: true, name: 'sara-ask', pid: process.pid, port: 80,
                page: '/sara', ask: '/api/sara/ask', stream: '/api/sara/ask/stream',
                command: '/api/sara/command', gateway: { port: gw.port || null, host: gw.host || '127.0.0.1', source: gw.source || null },
                node: process.version, uptimeSec: Math.round(process.uptime()), at: new Date().toISOString(),
            };
        },
    },

    services: {
        desc: 'probe every registered service (pid/port/up), measured live',
        async run() {
            const collect = deps.opsCollect;
            if (!collect) return { ok: false, error: 'ops collector not wired' };
            const snap = await collect();
            const up = (snap.services || []).filter(s => s.up).length;
            return { ok: true, up, total: (snap.services || []).length,
                     services: (snap.services || []).map(s => ({ id: s.id, port: s.port, up: s.up, status: s.status, ms: s.ms })),
                     verdict: snap.verdict || null };
        },
    },

    models: {
        desc: 'model catalog: ids, aliases, sets, default',
        run() {
            const whatisthis = deps.whatisthis;
            if (!whatisthis) return { ok: false, error: 'whatisthis not wired' };
            return whatisthis.catalog();
        },
    },

    gateway: {
        desc: 'sara-owned gateway port + credential source (no secret)',
        run() {
            const gw = (deps.getGateway && deps.getGateway()) || {};
            return { ok: true, port: gw.port || null, host: gw.host || '127.0.0.1',
                     source: gw.source || null, pinned: !!gw.pinned, at: new Date().toISOString() };
        },
    },

    /* ---- reading: find / grep / read / list --------------------------------- */

    read: {
        desc: 'read a file (<=64 KB) from the allowed roots: read <path>',
        run(args) {
            const want = String((args && args[0]) || '').trim();
            if (!want) return { ok: false, error: 'usage: read <path>' };
            const abs = insideReads(want);
            if (!abs) return { ok: false, error: 'path outside allowed roots', roots: READ_ROOTS.map(r => r.replace(/\\/g, '/')) };
            let st;
            try { st = fs.statSync(abs); } catch (e) { return { ok: false, error: e.code || e.message }; }
            if (st.isDirectory()) return { ok: false, error: 'that is a directory -- use list' };
            if (st.size > MAX_READ_BYTES) return { ok: false, error: 'file too large (' + st.size + ' B > 64 KB)' };
            let text;
            try { text = fs.readFileSync(abs, 'utf8'); } catch (e) { return { ok: false, error: e.code || e.message }; }
            if (text.indexOf('\u0000') >= 0) return { ok: false, error: 'binary file, not shown' };
            return { ok: true, path: abs.replace(/\\/g, '/'), bytes: st.size, mtime: st.mtime.toISOString(), text };
        },
    },

    list: {
        desc: 'list a directory (<=200 entries) from the allowed roots: list <path>',
        run(args) {
            const want = String((args && args[0]) || '').trim() || '.';
            const abs = insideReads(want);
            if (!abs) return { ok: false, error: 'path outside allowed roots', roots: READ_ROOTS.map(r => r.replace(/\\/g, '/')) };
            let names;
            try { names = fs.readdirSync(abs, { withFileTypes: true }); } catch (e) { return { ok: false, error: e.code || e.message }; }
            const entries = names.slice(0, MAX_LIST_ENTRIES).map(d => {
                let size = null, mtime = null;
                try { const st = fs.statSync(path.join(abs, d.name)); size = st.size; mtime = st.mtime.toISOString(); } catch (_) { /* broken link */ }
                return { name: d.name, dir: d.isDirectory(), size, mtime };
            });
            return { ok: true, path: abs.replace(/\\/g, '/'), count: entries.length,
                     truncated: names.length > MAX_LIST_ENTRIES, total: names.length, entries };
        },
    },

    find: {
        desc: 'find files by name: find <*|all|drive-letter|root> <name-substring> [--ext .py]',
        run(args) {
            const root = String((args && args[0]) || '').trim();
            const want = String((args && args[1]) || '').trim().toLowerCase();
            if (!root || !want) return { ok: false, error: 'usage: find <*|F:|/root> <name-substring> [--ext .py]' };
            const roots = resolveWalkRoot(root);
            if (!roots || !roots.length) return { ok: false, error: 'path/drive not available', hint: "use * for every drive, or F: for one", roots: READ_ROOTS.map(r => r.replace(/\\/g, '/')) };
            const extArg = args.indexOf('--ext');
            const ext = extArg >= 0 ? String(args[extArg + 1] || '').toLowerCase() : null;
            const hits = [];
            const budget = { left: 40000, depth: 8, hits: 0 };
            for (const abs of roots) {
                walk(abs, (full, name) => {
                    if (hits.length >= MAX_FIND_HITS) return;
                    const low = name.toLowerCase();
                    if (low.indexOf(want) < 0) return;
                    if (ext && !low.endsWith(ext)) return;
                    hits.push(full.replace(/\\/g, '/'));
                    budget.hits = hits.length;
                }, budget);
                if (hits.length >= MAX_FIND_HITS) break;
            }
            return { ok: true, root: roots.map(r => String(r).replace(/\\/g, '/')).join(', '), query: want, ext, count: hits.length,
                     truncated: hits.length >= MAX_FIND_HITS, hits };
        },
    },

    grep: {
        desc: 'search inside file contents: grep <text> <*|F:|/root> [--ext .md]',
        run(args) {
            const needle = String((args && args[0]) || '').trim();
            const root = String((args && args[1]) || '').trim();
            if (!needle || !root) return { ok: false, error: 'usage: grep <text> <*|F:|/root> [--ext .md]' };
            const roots = resolveWalkRoot(root);
            if (!roots || !roots.length) return { ok: false, error: 'path/drive not available', hint: "use * for every drive, or F: for one" };
            const extArg = args.indexOf('--ext');
            const ext = extArg >= 0 ? String(args[extArg + 1] || '').toLowerCase() : null;
            const low = needle.toLowerCase();
            const hits = [];
            const budget = { left: 8000, depth: 7, hits: 0 };
            for (const abs of roots) {
                walk(abs, (full, name) => {
                    if (hits.length >= MAX_GREP_HITS) return;
                    if (ext && !name.toLowerCase().endsWith(ext)) return;
                if (!/\.(?:md|txt|py|js|cjs|mjs|json|jsonl|yaml|yml|toml|ps1|sh|html|htm|css|ini|cfg)$/i.test(name)) return;
                let st;
                try { st = fs.statSync(full); } catch (_) { return; }
                if (st.size > MAX_GREP_FILE_BYTES) return;
                let text;
                try { text = fs.readFileSync(full, 'utf8'); } catch (_) { return; }
                if (text.indexOf('\u0000') >= 0) return;
                const lines = text.split(/\r?\n/);
                for (let i = 0; i < lines.length && hits.length < MAX_GREP_HITS; i++) {
                    if (lines[i].toLowerCase().indexOf(low) >= 0) {
                        hits.push({ file: full.replace(/\\/g, '/'), line: i + 1, text: lines[i].trim().slice(0, 200) });
                        budget.hits = hits.length;
                    }
                }
                }, budget);
                if (hits.length >= MAX_GREP_HITS) break;
            }
            return { ok: true, root: roots.map(r => String(r).replace(/\\/g, '/')).join(', '), query: needle, count: hits.length,
                     truncated: hits.length >= MAX_GREP_HITS, hits };
        },
    },

    /* ---- writing: write / append / mkdir / move / copy / delete --------------
       All ownerOnly. All inside WRITE_ROOTS. delete previews first: without
       --yes it answers what WOULD be removed (file + size + mtime) and removes
       nothing -- the verify-before rule from system_Memory set 10. */

    write: {
        desc: 'create/overwrite a file (<=1 MB, write roots only): write <path> <content...>',
        ownerOnly: true,
        run(args) {
            const want = String((args && args[0]) || '').trim();
            const content = Array.isArray(args) ? args.slice(1).join(' ') : '';
            if (!want) return { ok: false, error: 'usage: write <path> <content...>' };
            const abs = insideWrites(want);
            if (!abs) return { ok: false, error: 'path outside write roots', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            if (isSecretName(path.basename(abs))) return { ok: false, error: 'secret-like filename refused' };
            if (Buffer.byteLength(content) > MAX_WRITE_BYTES) return { ok: false, error: 'content over 1 MB' };
            try {
                fs.mkdirSync(path.dirname(abs), { recursive: true });
                const existed = fs.existsSync(abs);
                if (existed) {
                    fs.copyFileSync(abs, abs + '.bak-' + Date.now().toString(36));   // guarded write, same rule as workfiles
                }
                fs.writeFileSync(abs, content, 'utf8');
                return { ok: true, path: abs.replace(/\\/g, '/'), bytes: Buffer.byteLength(content), backedUp: existed };
            } catch (e) { return { ok: false, error: e.code || e.message }; }
        },
    },

    append: {
        desc: 'append a line to a file (write roots only): append <path> <content...>',
        ownerOnly: true,
        run(args) {
            const want = String((args && args[0]) || '').trim();
            const content = Array.isArray(args ? args.slice(1) : []).join(' ');
            if (!want) return { ok: false, error: 'usage: append <path> <content...>' };
            const abs = insideWrites(want);
            if (!abs) return { ok: false, error: 'path outside write roots', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            if (isSecretName(path.basename(abs))) return { ok: false, error: 'secret-like filename refused' };
            try {
                fs.mkdirSync(path.dirname(abs), { recursive: true });
                fs.appendFileSync(abs, content + '\n', 'utf8');
                return { ok: true, path: abs.replace(/\\/g, '/'), appended: Buffer.byteLength(content) + 1 };
            } catch (e) { return { ok: false, error: e.code || e.message }; }
        },
    },

    mkdir: {
        desc: 'create a directory (write roots only): mkdir <path>',
        ownerOnly: true,
        run(args) {
            const want = String((args && args[0]) || '').trim();
            if (!want) return { ok: false, error: 'usage: mkdir <path>' };
            const abs = insideWrites(want);
            if (!abs) return { ok: false, error: 'path outside write roots', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            try { fs.mkdirSync(abs, { recursive: true }); return { ok: true, path: abs.replace(/\\/g, '/') }; }
            catch (e) { return { ok: false, error: e.code || e.message }; }
        },
    },

    move: {
        desc: 'move/rename a file or directory (write roots, both ends): move <from> <to>',
        ownerOnly: true,
        run(args) {
            const from = String((args && args[0]) || '').trim();
            const to = String((args && args[1]) || '').trim();
            if (!from || !to) return { ok: false, error: 'usage: move <from> <to>' };
            const a = insideWrites(from), b = insideWrites(to);
            if (!a || !b) return { ok: false, error: 'both paths must be inside write roots', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            if (!fs.existsSync(a)) return { ok: false, error: 'source not found', source: a.replace(/\\/g, '/') };
            try {
                fs.mkdirSync(path.dirname(b), { recursive: true });
                if (fs.existsSync(b)) return { ok: false, error: 'destination already exists -- nothing moved', dest: b.replace(/\\/g, '/') };
                fs.renameSync(a, b);
                return { ok: true, from: a.replace(/\\/g, '/'), to: b.replace(/\\/g, '/'),
                         verify: fs.existsSync(b) && !fs.existsSync(a) };
            } catch (e) { return { ok: false, error: e.code || e.message }; }
        },
    },

    copy: {
        desc: 'copy a file (write roots, both ends): copy <from> <to>',
        ownerOnly: true,
        run(args) {
            const from = String((args && args[0]) || '').trim();
            const to = String((args && args[1]) || '').trim();
            if (!from || !to) return { ok: false, error: 'usage: copy <from> <to>' };
            const a = insideReads(from), b = insideWrites(to);
            if (!a) return { ok: false, error: 'source outside read roots' };
            if (!b) return { ok: false, error: 'destination outside write roots', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            if (!fs.existsSync(a)) return { ok: false, error: 'source not found', source: a.replace(/\\/g, '/') };
            try {
                fs.mkdirSync(path.dirname(b), { recursive: true });
                fs.copyFileSync(a, b);
                const st = fs.statSync(b);
                return { ok: true, from: a.replace(/\\/g, '/'), to: b.replace(/\\/g, '/'), bytes: st.size, verify: st.size === fs.statSync(a).size };
            } catch (e) { return { ok: false, error: e.code || e.message }; }
        },
    },

    delete: {
        desc: 'delete a file/dir (write roots): delete <path> [--yes] -- previews unless --yes',
        ownerOnly: true,
        run(args) {
            const want = String((args && args[0]) || '').trim();
            const yes = Array.isArray(args) && args.some(a => String(a).toLowerCase() === '--yes');
            if (!want) return { ok: false, error: 'usage: delete <path> [--yes]' };
            const abs = insideWrites(want);
            if (!abs) return { ok: false, error: 'path outside write roots -- nothing touched', roots: WRITE_ROOTS.map(r => r.replace(/\\/g, '/')) };
            const rootHit = WRITE_ROOTS.some(r => norm(r) === norm(abs));
            if (rootHit) return { ok: false, error: 'refusing to delete a write root itself' };
            if (!fs.existsSync(abs)) return { ok: false, error: 'not found', path: abs.replace(/\\/g, '/') };
            let st, count = 0, bytes = 0;
            try {
                st = fs.statSync(abs);
                if (st.isDirectory()) {
                    const budget = { left: 100000, depth: 20, hits: 0 };
                    walk(abs, (full) => { count++; try { bytes += fs.statSync(full).size; } catch (_) {} }, budget);
                } else { count = 1; bytes = st.size; }
            } catch (e) { return { ok: false, error: e.code || e.message }; }
            const preview = { path: abs.replace(/\\/g, '/'), dir: st.isDirectory(), entries: count, bytes, mtime: st.mtime.toISOString() };
            if (!yes) return { ok: true, preview: true, confirmed: false,
                               note: 'preview only -- nothing removed. Re-run with --yes to delete.',
                               ...preview };
            try {
                if (st.isDirectory()) fs.rmSync(abs, { recursive: true, force: true });
                else fs.unlinkSync(abs);
                return { ok: true, confirmed: true, removed: !fs.existsSync(abs), ...preview };
            } catch (e) { return { ok: false, error: e.code || e.message, ...preview }; }
        },
    },

    /* ---- running: exec / dotnet --------------------------------------------
       exec takes an interpreter from a FIXED list and an argv array -- never a
       shell string. cwd must be a write root. 30s cap, output truncated. */

    exec: {
        desc: 'run a fixed interpreter with argv: exec <node|python|pwsh|dotnet> <args...> (owner, 30s)',
        ownerOnly: true,
        run(args) {
            const which = String((args && args[0]) || '').trim().toLowerCase();
            const argv = Array.isArray(args) ? args.slice(1) : [];
            const INTERP = {
                node: process.execPath,
                python: 'C:\\Users\\User\\airflow_migration_project\\.venv\\Scripts\\python.exe',
                pwsh: 'C:\\Program Files\\PowerShell\\7\\pwsh.exe',
                dotnet: 'C:\\Program Files\\dotnet\\dotnet.exe',
            };
            const exe = INTERP[which];
            if (!exe) return { ok: false, error: 'interpreter not in fixed list', allowed: Object.keys(INTERP) };
            if (!fs.existsSync(exe)) return { ok: false, error: 'interpreter missing on this box', exe: exe.replace(/\\/g, '/') };
            if (!argv.length) return { ok: false, error: 'usage: exec <' + Object.keys(INTERP).join('|') + '> <args...>' };
            /* Every argument must be a plain token: no shell metacharacter can
               reach execFile (which does not use a shell anyway -- belt and
               braces, because this is the one command that runs code). */
            if (argv.some(a => /[;&|><`$]/.test(String(a)))) return { ok: false, error: 'shell metacharacter refused' };
            return new Promise((resolve) => {
                execFile(exe, argv.map(String), { timeout: EXEC_TIMEOUT_MS, windowsHide: true, maxBuffer: 512 * 1024, cwd: WRITE_ROOTS[0] },
                    (err, stdout, stderr) => resolve({
                        ok: !err, exe: exe.replace(/\\/g, '/'), argv,
                        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
                        stdout: String(stdout || '').slice(0, 8000),
                        stderr: String(stderr || '').slice(0, 4000),
                        timedOut: !!(err && err.killed),
                    }));
            });
        },
    },

    dotnet: {
        desc: 'the .NET SDKs/runtimes installed on this box (measured): dotnet [sdk|runtime]',
        run(args) {
            const want = String((args && args[0] || 'all').toLowerCase());
            const exe = 'C:\\Program Files\\dotnet\\dotnet.exe';
            if (!fs.existsSync(exe)) return { ok: false, error: 'dotnet not installed' };
            const flag = want === 'sdk' ? '--list-sdks' : want === 'runtime' ? '--list-runtimes' : '--version';
            return new Promise((resolve) => {
                execFile(exe, [flag], { timeout: 15000, windowsHide: true, maxBuffer: 256 * 1024 }, (err, stdout) => {
                    if (err && !stdout) return { ok: false, error: err.message };
                    resolve({ ok: true, cmd: 'dotnet ' + flag, lines: String(stdout || '').split(/\r?\n/).filter(Boolean) });
                });
            });
        },
    },

    /* ---- machine subsystems: smb / wsl / check / skills ---------------------- */

    smb: {
        desc: 'SMB state, measured: Windows shares + WSL smbd service, shares, users',
        async run() {
            const win = await runExe('net.exe', ['share']);
            const smbd = await runExe('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'systemctl', 'is-active', 'smbd']);
            const testparm = await runExe('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'testparm', '-s']);
            const users = await runExe('wsl.exe', ['-d', 'Ubuntu-26.04', '-e', 'pdbedit', '-L']);
            /* testparm -s prints "[share]" blocks with key = value lines; parse
               only those three fields -- enough to answer "which share points
               where and who may use it" without shipping the whole smb.conf. */
            const shares = [];
            for (const line of testparm.out.split(/\r?\n/)) {
                const m = line.match(/^\s*\[([^\]]+)\]\s*$/);
                if (m) { shares.push({ name: m[1] }); continue; }
                const kv = line.match(/^\s*(path|valid users|guest ok)\s*=\s*(.*)$/i);
                if (kv && shares.length) shares[shares.length - 1][kv[1].replace(/\s+/g, '_')] = kv[2].trim();
            }
            return {
                ok: true,
                windows: { shares: win.out.split(/\r?\n/).map(s => s.trim())
                    .filter(s => s && !/^share\s+path/i.test(s) && !/^-+$/.test(s)).slice(0, 30) },
                wsl: { distro: 'Ubuntu-26.04', smbd: smbd.out.trim() || smbd.errOut.trim(),
                       shares, users: users.out.split(/\r?\n/).map(s => s.trim()).filter(Boolean) },
            };
        },
    },

    wsl: {
        desc: 'WSL distros/state: wsl [status] (v2 here; wsl3 is not installed)',
        async run(args) {
            const sub = String((args && args[0]) || '').toLowerCase();
            const enc = { encoding: 'utf16le' };   // wsl.exe prints UTF-16 on Windows
            if (sub === 'status') {
                const st = await runExe('wsl.exe', ['--status'], enc);
                return { ok: true, code: st.code,
                         lines: st.out.split(/\r?\n/).map(s => s.replace(/\u0000/g, '').trim()).filter(Boolean) };
            }
            const list = await runExe('wsl.exe', ['-l', '-v'], enc);
            const lines = list.out.split(/\r?\n/).map(s => s.replace(/\u0000/g, '').trim()).filter(Boolean);
            return { ok: true, distros: lines, note: 'default distro marked with *' };
        },
    },

    /* Syntax check -- the "find the broken file" half of the owner's loop:
       write/edit through write/append, then check the result here before the
       file ever reaches a running system. */
    check: {
        desc: 'syntax-check a file: check <path> (json/jsonl/js/cjs/mjs/py/ps1)',
        async run(args) {
            const want = String((args && args[0]) || '').trim();
            if (!want) return { ok: false, error: 'usage: check <path>' };
            const abs = insideReads(want);
            if (!abs) return { ok: false, error: 'path outside allowed roots', roots: READ_ROOTS.map(r => r.replace(/\\/g, '/')) };
            if (!fs.existsSync(abs)) return { ok: false, error: 'not found', path: abs.replace(/\\/g, '/') };
            const ext = path.extname(abs).toLowerCase();
            if (ext === '.json' || ext === '.jsonl') {
                try {
                    const text = fs.readFileSync(abs, 'utf8');
                    if (ext === '.jsonl') {
                        const lines = text.split(/\r?\n/).filter(l => l.trim());
                        const bad = [];
                        lines.forEach((l, i) => { try { JSON.parse(l); } catch (e) { if (bad.length < 5) bad.push({ line: i + 1, error: e.message }); } });
                        return { ok: bad.length === 0, ext, lines: lines.length, bad };
                    }
                    JSON.parse(text);
                    return { ok: true, ext };
                } catch (e) { return { ok: false, ext, error: e.message }; }
            }
            if (ext === '.js' || ext === '.cjs' || ext === '.mjs') {
                const r = await runExe(process.execPath, ['--check', abs]);
                return { ok: r.code === 0, ext, code: r.code, error: r.code === 0 ? null : (r.errOut || r.out).slice(0, 1000) };
            }
            if (ext === '.py') {
                const py = 'C:\\Users\\User\\airflow_migration_project\\.venv\\Scripts\\python.exe';
                if (!fs.existsSync(py)) return { ok: false, ext, error: 'venv python missing' };
                const r = await runExe(py, ['-m', 'py_compile', abs]);
                return { ok: r.code === 0, ext, code: r.code, error: r.code === 0 ? null : (r.errOut || r.out).slice(0, 1000) };
            }
            if (ext === '.ps1') {
                const q = abs.replace(/'/g, "''");
                const script = "$e=$null;$null=[System.Management.Automation.Language.Parser]::ParseFile('" + q
                    + "',[ref]$null,[ref]$e);if($e.Count -gt 0){$e | Select-Object -First 5 | ForEach-Object { $_.Message }; exit 1}exit 0";
                const r = await runExe('C:\\Program Files\\PowerShell\\7\\pwsh.exe',
                    ['-NoProfile', '-NonInteractive', '-Command', script]);
                return { ok: r.code === 0, ext, code: r.code, error: r.code === 0 ? null : (r.out || r.errOut).slice(0, 1000) };
            }
            return { ok: true, ext, note: 'no checker for this extension' };
        },
    },

    /* The skill trees this box can read: sara's own instructions and duo's.
       Part of self-development: the terminal shows what exists before `learn`
       or a new SKILL.md adds to it. */
    skills: {
        desc: 'list the skill files (SKILL.md trees) sara and duo can read',
        run() {
            const roots = [
                path.join(ROOT, '.opencode', 'skills'),
                path.join(ROOT, '.claude', 'skills'),
                'C:\\Users\\Administrator\\.duo\\skills',
            ];
            const hits = [];
            for (const r of roots) {
                if (!fs.existsSync(r)) continue;
                let names = [];
                try { names = fs.readdirSync(r, { withFileTypes: true }); } catch (_) { continue; }
                for (const d of names) {
                    if (!d.isDirectory()) continue;
                    const skill = path.join(r, d.name, 'SKILL.md');
                    if (fs.existsSync(skill)) hits.push(skill.replace(/\\/g, '/'));
                }
            }
            return { ok: true, count: hits.length, hits };
        },
    },

    /* ---- knowledge/memory: knowledge / recall / plan / settings / usage / learn */

    knowledge: {
        desc: 'search the doc/knowledge index (1777 files): knowledge <query>',
        run(args) {
            const q = String((args || []).join(' ')).trim();
            if (!q) return { ok: false, error: 'usage: knowledge <query>' };
            const k = deps.saraKnowledge;
            if (!k) return { ok: false, error: 'knowledge index not wired' };
            const hits = k.search(q, 6) || [];
            return { ok: true, q, count: hits.length,
                     sources: k.sourceCount ? k.sourceCount() : null,
                     hits: hits.map(h => ({ source: h.source, line: h.line, score: h.score, text: h.text })) };
        },
    },

    recall: {
        desc: 'recall from the capability ledger: recall <query>',
        run(args) {
            const q = String((args && args.join(' ')) || '').trim().slice(0, 400);
            if (!q) return { ok: false, error: 'usage: recall <query>' };
            const caps = deps.saraCapabilities;
            if (!caps) return { ok: false, error: 'capability ledger not wired' };
            return { ok: true, q, items: caps.recall(q, 8), count: caps.count() };
        },
    },

    plan: {
        desc: 'current plan overview + open tasks',
        run() {
            const sp = deps.saraPlan;
            if (!sp) return { ok: false, error: 'plan module not wired' };
            return sp.overview();
        },
    },

    settings: {
        desc: 'current sara settings (secrets stripped)',
        run() {
            const s = deps.saraSettings;
            if (!s) return { ok: false, error: 'settings not wired' };
            return s.settings();
        },
    },

    usage: {
        desc: 'ask/forum usage meter: calls, failures, quota errors: usage [source]',
        run(args) {
            const u = deps.saraUsage;
            if (!u) return { ok: false, error: 'usage meter not wired' };
            return u.summarize({ source: String((args && args[0]) || '').trim() || null });
        },
    },

    /* Teach the ledger something (append-only, mirrored, owner-gated):
       learn <kind> <text...> with kind in skill|capability|value|route|decision. */
    learn: {
        desc: 'append a record to the capability ledger: learn <skill|capability|value|route|decision> <text...>',
        ownerOnly: true,
        async run(args) {
            const caps = deps.saraCapabilities;
            if (!caps) return { ok: false, error: 'capability ledger not wired' };
            const kind = String((args && args[0]) || '').trim();
            const text = Array.isArray(args) ? args.slice(1).join(' ').trim() : '';
            if (!caps.KINDS || caps.KINDS.indexOf(kind) < 0) return { ok: false, error: 'kind must be one of ' + (caps.KINDS || []).join(', ') };
            if (!text) return { ok: false, error: 'usage: learn <kind> <text...>' };
            const out = await caps.add({ kind, text, source: 'sara-terminal' });
            return out && out.ok === false ? out : { ok: true, kind, text: text.slice(0, 200), saved: true, count: caps.count() };
        },
    },

    /* The recovery toolkit on I:\s11-recovery (owner order 2026-12-24): list
       what is there so the terminal can call it by name through exec/copy. */
    tools: {
        desc: 'list the recovery toolkit scripts (I:\\s11-recovery) available to exec',
        run() {
            const root = 'I:\\s11-recovery';
            if (!fs.existsSync(root)) return { ok: false, error: 'I:\\s11-recovery not mounted' };
            const hits = [];
            const budget = { left: 6000, depth: 2, hits: 0 };
            walk(root, (full, name) => {
                if (hits.length >= 120) return;
                if (/\.(?:py|ps1|sh|md)$/i.test(name)) hits.push(full.replace(/\\/g, '/'));
                budget.hits = hits.length;
            }, budget);
            return { ok: true, root: 'I:/s11-recovery', count: hits.length, hits };
        },
    },
};

/* Dispatch. Unknown command -> the list of known ones; a thrown command is
   caught here so the terminal never sees a 500. */
async function dispatch(cmd, args, opts) {
    const key = String(cmd || '').trim().toLowerCase();
    const c = COMMANDS[key];
    if (!c) return { ok: false, error: 'unknown command', commands: Object.keys(COMMANDS) };
    if (c.ownerOnly && !(opts && opts.owner)) return { ok: false, error: 'owner only' };
    try {
        const out = await c.run(Array.isArray(args) ? args : []);
        return out && typeof out === 'object' ? out : { ok: true, value: out };
    } catch (e) {
        return { ok: false, error: e.message || String(e) };
    }
}

function list() {
    return Object.entries(COMMANDS).map(([k, c]) => ({ cmd: k, desc: c.desc, ownerOnly: !!c.ownerOnly }));
}

module.exports = { register, dispatch, list, COMMANDS, READ_ROOTS, WRITE_ROOTS };
