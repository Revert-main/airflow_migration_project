'use strict';

/* ===========================================================================
   workfiles — browse the work folders, import a file, and certify what came in.

   Three jobs that belong together:

   1. Read the work. The folders that matter are split across the divide: the
      project (dags, chocolate_server, pages) lives on Windows, and the scripts
      that run this box (whatisthis toolkit, localsync, portal_proxy) live in the
      WSL home. One page lists both, and a listing that cannot be read says so
      instead of showing an empty folder -- an empty folder and a wedged 9p
      mount look identical otherwise, and that exact confusion has cost this
      machine a morning already (see ops/index.cjs).

   2. Import a file, into one folder and nowhere else. `workfiles_inbox/` is the
      only place this module writes. There is no route to write into dags/ or
      anywhere else on purpose: a web page that can drop files into a live DAG
      folder is not a file viewer any more.

   3. Certify. Every import is checked before it is called good -- UTF-8, JSON,
      Python syntax (parsed, never executed), the permanent name ban, and
      credential patterns. The same checks run on any browsed file on demand.
      A failed check is reported with its line number, and a secret finding
      names the pattern and the line but never prints the matched text: this
      portal answers from the LAN, and a page that echoes credentials into its
      own output is a leak with extra steps.

   Tools come from this-project (the WSL home), run as fixed argument lists
   through wsl.exe with no shell, so there is nothing to inject. WSL cold
   starts are slow enough to trip a timeout (measured: a quiet box answers
   `wsl echo` in 0.3s and a cold one in 9s+); a tool that times out reports
   that it could not ask, not that the thing is broken.
   =========================================================================== */

const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');

const PROJECT = path.resolve(__dirname, '..', '..');
const INBOX = path.join(PROJECT, 'workfiles_inbox');

/* The only folders this module will address. `writable` exists once, on the
   inbox; everything else is read-only by construction, not by a check. The WSL
   root is reached through the \\wsl.localhost UNC share -- no process needed
   for browsing, which is also why a hung WSL shows up as a slow listing here
   rather than a failure, and the timeout below turns that into an honest
   "could not read" instead of a hanging request. */
const ROOTS = [
    {
        id: 'project', label: 'airflow_migration_project', base: PROJECT,
        note: 'งานหลัก — dags, chocolate_server, pages, tools'
    },
    {
        id: 'wsl', label: 'this-project (WSL home)',
        base: '\\\\wsl.localhost\\Ubuntu-26.04\\home\\this-project',
        note: 'สคริปต์ฝั่ง WSL — whatisthis, localsync, portal_proxy'
    },
    {
        id: 'inbox', label: 'กล่องนำเข้า (workfiles_inbox)', base: INBOX, writable: true,
        note: 'ที่เดียวที่หน้านี้เขียนได้ — ไฟล์ที่นำเข้าผ่านหน้านี้'
    }
];

/* Tools lifted from this-project. Fixed argv, no shell, no user input in the
   command. `wsl --exec` rather than `bash -lc`: no profile, no $ expansion, and
   the arguments arrive as argv, not through a quoting layer. */
const TOOLS = [
    {
        id: 'wsl-health', label: 'สุขภาพ this-project (health.py)',
        hint: 'duplicates, secrets, world-writable, dead references — ทั้งบ้าน WSL',
        argv: ['python3', '/home/this-project/whatisthis/health.py', '--json'],
        timeout: 120000, kind: 'read'
    },
    {
        id: 'wsl-dagcheck', label: 'ตรวจ DAG จริง (dagcheck.py --all)',
        hint: 'ทุก DAG ที่ Airflow จำลองได้ — พูด API 8091 ตรง',
        argv: ['python3', '/home/this-project/whatisthis/dagcheck.py', '--all'],
        timeout: 180000, kind: 'read'
    },
    {
        id: 'wsl-dagmap', label: 'map DAG ทั้งหมด (dagmap.py)',
        hint: 'docstring + @dag + @task + dependency จากซอร์สจริง',
        argv: ['python3', '/home/this-project/whatisthis/dagmap.py'],
        timeout: 120000, kind: 'read'
    },
    {
        id: 'wsl-dotfind', label: 'find โฟลเดอร์ this-project (dotfind.py)',
        hint: 'โครงสร้างบ้าน WSL ระดับ 2 — JSON',
        argv: ['python3', '/home/this-project/whatisthis/dotfind.py',
            '/home/this-project', '--depth', '2', '--json'],
        timeout: 60000, kind: 'read'
    },
    {
        id: 'wsl-syncstatus', label: 'localsync status',
        hint: 'repo WSL กับ dags/ ฝั่ง Windows ตรงกันไหม',
        argv: ['python3', '/home/this-project/localsync.py', 'status'],
        timeout: 60000, kind: 'read'
    },
    {
        id: 'wsl-dagdiff', label: 'localsync dagdiff',
        hint: 'ไฟล์ DAG ตัวไหนใหม่กว่ากัน 两边 — report เท่านั้น',
        argv: ['python3', '/home/this-project/localsync.py', 'dagdiff'],
        timeout: 60000, kind: 'read'
    }
];

/* Checks. Each returns { ok, detail } and never throws. `ok: null` means the
   check does not apply to this file -- different from pass and from fail. */
const SECRET_PATTERNS = [
    { id: 'pem-key', re: /-----BEGIN [A-Z ]*PRIVATE KEY-----/, label: 'private key block' },
    { id: 'aws-id', re: /\bAKIA[0-9A-Z]{16}\b/, label: 'AWS access key id' },
    { id: 'github-pat', re: /\bghp_[A-Za-z0-9]{20,}\b/, label: 'GitHub personal access token' },
    { id: 'inline-secret', re: /(?:password|passwd|secret|api[_-]?key|token)\s*[:=]\s*["'][^"'\s]{6,}["']/i, label: 'credential assignment' }
];

/* ast.parse, never py_compile: compiling writes __pycache__ next to the file,
   and this check must not write anything. The file path is argv[1] to a fixed
   program; execFile passes it without a shell, so nothing to quote. */
const PY_AST = 'import ast,sys; ast.parse(open(sys.argv[1],encoding="utf-8",errors="replace").read(),filename=sys.argv[1])';

function exec(cmd, argv, timeout) {
    return new Promise((resolve) => {
        execFile(cmd, argv, { timeout, windowsHide: true, maxBuffer: 8 * 1024 * 1024 },
            (err, stdout, stderr) => resolve({
                out: String(stdout || ''),
                err: String(stderr || ''),
                code: err ? (err.code === undefined || err.code === null ? 1 : err.code) : 0,
                killed: !!(err && err.killed)
            }));
    });
}

function withTimeout(p, ms, what) {
    let t;
    return Promise.race([
        p,
        new Promise((_, rej) => { t = setTimeout(() => rej(new Error(what + ': timed out after ' + ms + 'ms')), ms); })
    ]).finally(() => clearTimeout(t));
}

/* root+path -> absolute, or throw. Same shape as the portal's sandboxPath:
   reject .., drive letters and NUL up front, then prove containment after
   resolution, because prefix-string checks alone miss symlink-style tricks. */
function resolveIn(rootId, rel) {
    const root = ROOTS.find(r => r.id === String(rootId || ''));
    if (!root) throw new Error('no such root: ' + rootId);
    const r = String(rel == null ? '' : rel).replace(/\\/g, '/').trim();
    if (r.includes('..') || /^[a-zA-Z]:/.test(r) || r.includes('\0')) throw new Error('path blocked');
    const clean = r.startsWith('/') ? r.slice(1) : r;
    const base = path.resolve(root.base);
    const abs = path.resolve(base, clean === '' ? '.' : clean);
    if (abs !== base && !abs.startsWith(base + path.sep)) throw new Error('path outside root');
    return { root, base, abs };
}

const READ_CAP = 512 * 1024;

async function listDir(abs) {
    const names = await withTimeout(fs.promises.readdir(abs, { withFileTypes: true }), 15000, 'list');
    /* Cap the stat pass: a big WSL folder over 9p can take seconds per entry,
       and the listing itself is the answer people came for. Directories first,
       then name -- the order a person expects and the one that puts the folder
       they just left at the top. */
    const shown = names.slice(0, 400);
    const entries = await Promise.all(shown.map(async (d) => {
        const full = path.join(abs, d.name);
        try {
            const st = await withTimeout(fs.promises.stat(full), 8000, 'stat');
            return {
                name: d.name, dir: d.isDirectory(),
                size: d.isDirectory() ? null : st.size,
                mtime: st.mtime.toISOString()
            };
        } catch (e) {
            return { name: d.name, dir: d.isDirectory(), size: null, mtime: null, unreadable: true };
        }
    }));
    entries.sort((a, b) => (b.dir - a.dir) || a.name.localeCompare(b.name));
    return { entries, truncated: names.length > shown.length, total: names.length };
}

async function readFileCapped(abs) {
    const st = await withTimeout(fs.promises.stat(abs), 10000, 'stat');
    if (st.size > READ_CAP) {
        return { meta: { size: st.size, mtime: st.mtime.toISOString() }, content: null, reason: 'ไฟล์ใหญ่เกิน ' + (READ_CAP / 1024) + ' KB — ไม่อ่านขึ้นหน้าเว็บ' };
    }
    const buf = await withTimeout(fs.promises.readFile(abs), 20000, 'read');
    /* NUL in the first 8 KB means binary. Showing raw bytes as text produces
       mojibake that reads like a corrupted file rather than a real one. */
    if (buf.subarray(0, 8192).includes(0)) {
        return { meta: { size: st.size, mtime: st.mtime.toISOString() }, content: null, reason: 'ไฟล์ binary — ไม่ใช่ข้อความ' };
    }
    return { meta: { size: st.size, mtime: st.mtime.toISOString() }, content: buf.toString('utf8') };
}

/* The certifier. Reads the file itself so the contract is one path. */
async function certify(abs, name) {
    const checks = [];
    const add = (id, label, ok, detail) => checks.push({ id, label, ok, detail: detail || '' });

    let buf;
    try {
        const st = await fs.promises.stat(abs);
        add('size', 'ขนาด', true, st.size + ' bytes');
        if (st.size > READ_CAP) { add('utf8', 'UTF-8', null, 'ข้าม — ไฟล์ใหญ่เกินตรวจ'); return { checks }; }
        buf = await fs.promises.readFile(abs);
    } catch (e) {
        add('read', 'อ่านไฟล์', false, e.message);
        return { checks };
    }

    /* Strict UTF-8: a fatal decode is a real finding -- a file that claims to
       be text but is not valid UTF-8 will break every tool that reads it. */
    let text = null;
    try {
        text = new TextDecoder('utf-8', { fatal: true }).decode(buf);
        const lines = text.split('\n').length;
        add('utf8', 'UTF-8', true, lines + ' บรรทัด' + (text.includes('\r\n') ? ' · CRLF' : ' · LF'));
    } catch (e) {
        add('utf8', 'UTF-8', false, 'ไม่ใช่ UTF-ที่ valid — มี byte นอกชุด');
    }

    const lower = String(name || '').toLowerCase();
    if (lower.endsWith('.json') && text !== null) {
        try { JSON.parse(text); add('json', 'JSON แปลงได้', true, ''); }
        catch (e) { add('json', 'JSON แปลงได้', false, e.message); }
    }
    if (lower.endsWith('.py') && text !== null) {
        const r = await exec(path.join(PROJECT, '.venv', 'Scripts', 'python.exe'), ['-c', PY_AST, abs], 30000);
        add('python', 'Python ไวยากรณ์ถูก (ast.parse — ไม่รัน)', r.code === 0,
            r.code === 0 ? '' : (r.err || r.out).trim().split(/\r?\n/).slice(-3).join('\n'));
    }

    /* The permanent name ban, on the content and on the filename. \b keeps
       enjoy/pyvjoy out of scope exactly as the rule requires: the ban is the
       standalone name, not the substring. */
    const banned = [];
    if (text !== null) {
        text.split(/\r?\n/).forEach((ln, i) => { if (/\bjoy\b/i.test(ln)) banned.push('บรรทัด ' + (i + 1)); });
    }
    if (/\bjoy\b/i.test(String(name || ''))) banned.push('ชื่อไฟล์');
    add('name-ban', 'ชื่อต้องห้าม (jo\u0079 → photal)', banned.length === 0,
        banned.length ? 'พบ: ' + banned.slice(0, 5).join(', ') : '');

    if (text !== null) {
        const hits = [];
        text.split(/\r?\n/).forEach((ln, i) => {
            for (const p of SECRET_PATTERNS) {
                if (p.re.test(ln)) hits.push({ line: i + 1, label: p.label });
            }
        });
        /* Pattern and line, never the matched text. */
        add('secrets', 'รูปแบบรหัสผ่าน/คีย์', hits.length === 0,
            hits.length ? hits.slice(0, 5).map(h => 'บรรทัด ' + h.line + ': ' + h.label).join(' · ') : '');
    }
    return { checks };
}

function safeName(raw) {
    const n = String(raw == null ? '' : raw).trim();
    /* No leading dot (no dotfiles), no separators, plain charset; the inbox is
       flat, so there is no way to address a subfolder or another root. */
    if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/.test(n)) {
        throw new Error('ชื่อไฟล์ต้องเป็น letters/numbers/. _ - ขึ้นต้นด้วยตัวอักษรหรือเลข ยาวไม่เกิน 120');
    }
    return n;
}

function registerWorkfiles(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const prefix = '/api/workfiles';

    app.get(prefix + '/roots', fileAuth, (req, res) => {
        res.json({
            ok: true,
            roots: ROOTS.map(r => ({ id: r.id, label: r.label, note: r.note, writable: !!r.writable })),
            tools: TOOLS.map(t => ({ id: t.id, label: t.label, hint: t.hint, kind: t.kind }))
        });
    });

    app.get(prefix + '/list', fileAuth, async (req, res) => {
        try {
            const { abs } = resolveIn(req.query.root, req.query.path);
            const l = await listDir(abs);
            res.json({ ok: true, root: req.query.root, path: String(req.query.path || ''), ...l });
        } catch (e) {
            /* A WSL timeout lands here and reads as itself: could not read, not empty. */
            res.status(400).json({ ok: false, error: e.message });
        }
    });

    app.get(prefix + '/read', fileAuth, async (req, res) => {
        try {
            const { abs } = resolveIn(req.query.root, req.query.path);
            const f = await readFileCapped(abs);
            res.json({ ok: true, name: path.basename(abs), ...f });
        } catch (e) {
            res.status(400).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/check', fileAuth, async (req, res) => {
        try {
            const b = req.body || {};
            const { abs } = resolveIn(b.root, b.path);
            const r = await certify(abs, path.basename(abs));
            res.json({ ok: true, name: path.basename(abs), checks: r.checks });
        } catch (e) {
            res.status(400).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/import', fileAuth, async (req, res) => {
        try {
            const b = req.body || {};
            const name = safeName(b.name);
            const content = String(b.content == null ? '' : b.content);
            if (!content.length) return res.status(400).json({ ok: false, error: 'เนื้อหาว่าง' });
            if (Buffer.byteLength(content, 'utf8') > 2 * 1024 * 1024) {
                return res.status(400).json({ ok: false, error: 'ใหญ่เกิน 2 MB' });
            }
            await fs.promises.mkdir(INBOX, { recursive: true });
            /* Never overwrite silently: an existing name gets a timestamp tail
               and the response says which name was actually written. */
            let final = name;
            if (fs.existsSync(path.join(INBOX, final))) {
                final = name.replace(/(\.[A-Za-z0-9]+)?$/, '_' + Date.now().toString(36) + '$1');
            }
            const abs = path.join(INBOX, final);
            await fs.promises.writeFile(abs, content, 'utf8');
            const r = await certify(abs, final);
            const sha = crypto.createHash('sha256').update(content, 'utf8').digest('hex').slice(0, 16);
            res.json({ ok: true, name: final, sha256_16: sha, checks: r.checks });
        } catch (e) {
            res.status(400).json({ ok: false, error: e.message });
        }
    });

    /* Delete exists for the inbox only, and only for a direct child file: the
       certifier needs to clean up the fixtures it imports, and a cleanup path
       that could reach anything else would be worse than no delete at all. */
    app.post(prefix + '/delete', fileAuth, async (req, res) => {
        try {
            const name = safeName((req.body || {}).name);
            const abs = path.join(INBOX, name);
            if (!abs.startsWith(path.resolve(INBOX) + path.sep)) {
                return res.status(400).json({ ok: false, error: 'path outside inbox' });
            }
            await fs.promises.unlink(abs);
            res.json({ ok: true, deleted: name });
        } catch (e) {
            res.status(400).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/run', fileAuth, async (req, res) => {
        const id = String((req.body || {}).tool || '');
        const tool = TOOLS.find(t => t.id === id);
        if (!tool) return res.status(400).json({ ok: false, error: 'no such tool: ' + id });
        const started = Date.now();
        const r = await exec('wsl.exe', ['-d', 'Ubuntu-26.04', '--exec'].concat(tool.argv), tool.timeout);
        const timedOut = r.killed;
        res.json({
            ok: r.code === 0 && !timedOut,
            tool: tool.id, label: tool.label,
            exitCode: r.code, ms: Date.now() - started,
            output: r.out.split(/\r?\n/).slice(-60).join('\n'),
            error: r.err ? r.err.split(/\r?\n/).slice(-12).join('\n') : null,
            /* The honest third answer. WSL cold starts measured 9s+ on this box;
               a timeout there is "could not ask", and the page must say that
               rather than painting a red result on a healthy tool. */
            note: timedOut
                ? 'หมดเวลา — WSL อาจ cold start หรือยุ่ง กดใหม่อีกที ไม่ใช่หลักฐานว่าเครื่องมือพัง'
                : null
        });
    });

    app.get('/workfiles', fileAuth, (req, res) => {
        const f = path.join(__dirname, 'workfiles.html');
        if (fs.existsSync(f)) return res.sendFile(f);
        res.status(404).send('workfiles.html not found at ' + f);
    });
    app.get('/api/workfiles', (req, res) => res.redirect(302, '/workfiles'));
}

module.exports = { registerWorkfiles, resolveIn, certify, safeName, ROOTS, TOOLS };
