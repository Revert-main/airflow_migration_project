'use strict';

/* ===========================================================================
   shiftbot — page/file drift action.

   The question it answers is deliberately concrete: "the page says one thing,
   the file on disk says another — where did the file actually go, and is the
   copy we found still the right program?" It never guesses from a filename
   alone. A candidate found by the drive scan is accepted only after its
   contents pass the same markers/semantic checks as the expected file.

   Wired by chocolate_server/server.cjs with the host's live workIndex scanner
   and the shifts ledger/notifier, so a drift leaves a bot-readable record and
   a visible alert instead of a green panel built on stale constants.
   =========================================================================== */

const fs = require('fs');
const path = require('path');
const http = require('http');
const https = require('https');

const MAX_READ = 3 * 1024 * 1024;
const AUTO_MS = 10 * 60 * 1000;

function canon(p) {
    return String(p || '').replace(/\//g, '\\').toLowerCase();
}
function clip(s, n) {
    const v = String(s == null ? '' : s);
    return v.length > n ? v.slice(0, n) + '…' : v;
}
function textChecks(text, required, forbidden) {
    const out = [];
    (required || []).forEach((m) => {
        out.push({ label: 'has: ' + clip(m, 90), pass: text.indexOf(m) !== -1 });
    });
    (forbidden || []).forEach((m) => {
        out.push({ label: 'absent: ' + clip(m, 90), pass: text.indexOf(m) === -1 });
    });
    return out;
}
function readLimited(file) {
    const st = fs.statSync(file);
    if (!st.isFile()) throw new Error('not a file: ' + file);
    const fd = fs.openSync(file, 'r');
    try {
        const size = Math.min(st.size, MAX_READ);
        const buf = Buffer.alloc(size);
        fs.readSync(fd, buf, 0, size, 0);
        return { text: buf.toString('utf8'), size: st.size, truncated: st.size > MAX_READ };
    } finally {
        fs.closeSync(fd);
    }
}
function jsonChecks(text, fn) {
    try {
        const j = JSON.parse(text);
        return fn(j);
    } catch (e) {
        return [{ label: 'valid JSON', pass: false, detail: e.message }];
    }
}

const TARGETS = [
    {
        id: 'vscode0-config',
        label: 'VSCODE0 config.json',
        basename: 'config.json',
        expected: 'L:\\VSCODE0_LOCALHOST_UI\\config.json',
        validate: (text) => textChecks(text,
            ['"name": "VSCODE0_LOCALHOST_UI"', '"port": 8097', 'L:\\\\VSCODE0_LOCALHOST_UI'],
            ['H:\\\\VSCODE0_LOCALHOST_UI']
        ).concat(jsonChecks(text, (j) => [
            { label: 'port === 8097', pass: Number(j.port) === 8097, detail: 'port=' + j.port },
            { label: 'programRoot on K:', pass: /^L:\\/i.test(String(j.programRoot || '')), detail: String(j.programRoot || '') },
            { label: 'storageRoot on K:', pass: /^L:\\/i.test(String(j.storageRoot || '')), detail: String(j.storageRoot || '') },
            { label: 'uiFolder on K:', pass: /^L:\\/i.test(String(j.uiFolder || '')), detail: String(j.uiFolder || '') },
            { label: 'logFile on K:', pass: /^L:\\/i.test(String(j.logFile || '')), detail: String(j.logFile || '') }
        ]))
    },
    {
        id: 'vscode0-server',
        label: 'VSCODE0 server.js',
        basename: 'server.js',
        expected: 'L:\\VSCODE0_LOCALHOST_UI\\server.js',
        validate: (text) => textChecks(text,
            ['VSCODE0_LOCALHOST_UI', 'CFG.storageRoot', 'CFG.port', '8097'],
            ['drive H:', 'H:\\VSCODE0_LOCALHOST_UI', '127.0.0.1:8096']
        )
    },
    {
        id: 'vscode0-ui',
        label: 'VSCODE0 ui/index.html',
        basename: 'index.html',
        expected: 'L:\\VSCODE0_LOCALHOST_UI\\ui\\index.html',
        validate: (text) => textChecks(text,
            ['VSCODE0_LOCALHOST_UI', 'L:\\VSCODE0_LOCALHOST_UI\\storage', '127.0.0.1:8097', '/VSCODE0_LOCALHOST_UI'],
            ['H:\\VSCODE0_LOCALHOST_UI', 'storage on H:', '127.0.0.1:8096']
        )
    },
    {
        id: 'portal-vscode-page',
        label: 'Portal /vscode page',
        basename: 'vscode.html',
        expected: path.join('C:\\Users\\User\\airflow_migration_project', 'pages', 'vscode.html'),
        validate: (text) => textChecks(text,
            ['VS Code', ':8095 serves THIS management page', 'vscode_page_8095_proxy.cjs', 'หน้าจัดการนี้', '127.0.0.1:8097'],
            [' storage on H: ', 'H:\\VSCODE0_LOCALHOST_UI', '127.0.0.1:8096']
        )
    },
    {
        id: 'vscode-8095-proxy',
        label: '8095 management-page proxy',
        basename: 'vscode_page_8095_proxy.cjs',
        expected: path.join('C:\\Users\\User\\airflow_migration_project', 'chocolate_server', 'vscode_page_8095_proxy.cjs'),
        validate: (text) => textChecks(text,
            ['LISTEN_PORT = 8095', 'PORTAL_PORT = 80', "'/vscode'", 'const server = http.createServer'],
            ['code_server_8095_relay.py']
        )
    },
    {
        id: 'portal-vscode0-relay',
        label: 'Portal VSCODE0 relay',
        basename: 'server.cjs',
        expected: path.join('C:\\Users\\User\\airflow_migration_project', 'chocolate_server', 'server.cjs'),
        validate: (text) => textChecks(text,
            ["VSCODE0_UPSTREAM = { host: '127.0.0.1', port: 8097 }", 'function vscode0Relay', 'registerShiftBot'],
            ["VSCODE0_LOCALHOST_UI offline (127.0.0.1:8096)"]
        )
    }
];

const PORT_CHECKS = [
    {
        id: 'portal-80', label: 'Portal :80', port: 80, path: '/tools/health',
        eval: (r) => ({
            ok: r.status === 200 && /"ok"\s*:\s*true/.test(r.body),
            detail: 'HTTP ' + r.status + ' ' + clip(r.body, 120)
        })
    },
    {
        id: 'code-server-8090', label: 'Code-server :8090 (local editor)', port: 8090, path: '/',
        eval: (r) => {
            const loc = String(r.headers.location || '');
            const ok = (r.status === 302 || r.status === 200) &&
                (loc.indexOf('/mnt/c/Users/User/airflow_migration_project') !== -1 ||
                 /code-server/i.test(r.body));
            return { ok: ok, detail: 'HTTP ' + r.status + ' location=' + clip(loc, 120) };
        }
    },
    {
        id: 'vscode-page-8095', label: 'Management page :8095', port: 8095, path: '/',
        eval: (r) => ({
            ok: r.status === 200 && /VS Code/i.test(r.body) && /8095|จัดการ|หน้า/i.test(r.body),
            detail: 'HTTP ' + r.status + ' ' + clip(r.body.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '), 140)
        })
    },
    {
        id: 'public-bridge-8096', label: 'Public bridge :8096', port: 8096, path: '/healthz',
        eval: (r) => ({
            ok: r.status === 200 && /public-bridge/.test(r.body),
            detail: 'HTTP ' + r.status + ' ' + clip(r.body, 140)
        })
    },
    {
        /* External front door. The hostname is read from the keeper's live
           endpoint file, so a tunnel rotation is checked at its new address. */
        id: 'public-tunnel', label: 'Public Cloudflare tunnel', port: 443, path: '/healthz', external: true,
        eval: (r) => ({
            ok: r.status === 200 && /public-bridge/.test(r.body),
            detail: 'HTTP ' + r.status + ' ' + clip(r.body, 140)
        })
    },
    {
        id: 'vscode0-direct-8097', label: 'VSCODE0 :8097 (loopback)', port: 8097, path: '/api/status',
        eval: (r) => {
            let ok = r.status === 200;
            let detail = 'HTTP ' + r.status + ' ' + clip(r.body, 120);
            try {
                const j = JSON.parse(r.body);
                ok = ok && j.ok === true && /^L:\\/i.test(String(j.program_root || ''));
                detail += ' program_root=' + String(j.program_root || '');
            } catch (e) { ok = false; detail += ' invalid JSON'; }
            return { ok: ok, detail: detail };
        }
    },
    {
        id: 'vscode0-relay-80', label: 'VSCODE0 portal relay /vscode0', port: 80, path: '/vscode0/api/status',
        eval: (r) => {
            let ok = r.status === 200;
            try { const j = JSON.parse(r.body); ok = ok && j.ok === true; } catch (e) { ok = false; }
            return { ok: ok, detail: 'HTTP ' + r.status + ' ' + clip(r.body, 120) };
        }
    }
];

function httpGet(port, uri, timeoutMs) {
    return new Promise((resolve) => {
        const started = Date.now();
        const req = http.request({
            host: '127.0.0.1', port: port, path: uri, method: 'GET',
            headers: { 'user-agent': 'shiftbot/1.0', accept: '*/*' }
        }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { if (body.length < 20000) body += c; });
            res.on('end', () => resolve({
                status: res.statusCode || 0,
                headers: res.headers || {},
                body: body,
                ms: Date.now() - started
            }));
        });
        req.setTimeout(timeoutMs || 5000, () => req.destroy(new Error('timeout')));
        req.on('error', (e) => resolve({
            status: 0, headers: {}, body: '',
            error: e.message, ms: Date.now() - started
        }));
        req.end();
    });
}

/* The Cloudflare quick-tunnel hostname is written to public_endpoints.json by
   cloudflared_keeper.ps1 every time it changes. Read it per check: hardcoding
   the hostname here would recreate exactly the stale-page drift this bot
   exists to catch. */
function publicEndpoint(projectRoot) {
    try {
        const file = path.join(projectRoot, 'infinity_memory', 'public_endpoints.json');
        const j = JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, ''));
        const url = String(j.web || '').trim();
        return /^https?:\/\//i.test(url) ? url.replace(/\/+$/, '') : null;
    } catch (e) { return null; }
}

function fetchUrl(rawUrl, timeoutMs) {
    return new Promise((resolve) => {
        let u;
        try { u = new URL(rawUrl); }
        catch (e) { return resolve({ status: 0, headers: {}, body: '', error: 'bad url: ' + e.message, ms: 0 }); }
        const started = Date.now();
        const lib = u.protocol === 'https:' ? https : http;
        const req = lib.request({
            host: u.hostname, port: u.port || undefined,
            path: (u.pathname || '/') + (u.search || ''), method: 'GET',
            headers: { 'user-agent': 'shiftbot/1.0', accept: '*/*' }
        }, (res) => {
            let body = '';
            res.setEncoding('utf8');
            res.on('data', (c) => { if (body.length < 20000) body += c; });
            res.on('end', () => resolve({
                status: res.statusCode || 0,
                headers: res.headers || {},
                body: body,
                ms: Date.now() - started
            }));
        });
        req.setTimeout(timeoutMs || 15000, () => req.destroy(new Error('timeout')));
        req.on('error', (e) => resolve({
            status: 0, headers: {}, body: '',
            error: e.message, ms: Date.now() - started
        }));
        req.end();
    });
}

function candidateScore(candidate, expected) {
    const c = canon(candidate.path);
    const e = canon(expected);
    if (c === e) return 1000;
    let score = 0;
    const cParts = c.split('\\');
    e.split('\\').forEach((part, i) => {
        if (part && cParts.indexOf(part) !== -1) score += 20 + i;
    });
    if (c.indexOf(canon(path.dirname(expected))) !== -1) score += 120;
    if (/[\\/](node_modules|\.git|AppData)[\\/]/i.test(candidate.path)) score -= 80;
    return score;
}

function registerShiftBot(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const ownerOnly = o.ownerOnly || function (req, res, next) { next(); };
    const ledger = o.ledger || function () { };
    const workIndex = o.workIndex;
    const shiftOf = o.shiftOf || function () { return { date: '', shift: '' }; };
    const appendNote = o.appendNote || function () { };
    const pushShiftNotification = o.pushShiftNotification || function () { return { id: null }; };
    const projectRoot = o.projectRoot || path.resolve(__dirname, '..', '..');
    const pagesDir = o.pagesDir || path.join(projectRoot, 'pages');
    const reportFile = path.join(projectRoot, 'infinity_memory', 'shiftbot_report.json');
    const pageFile = path.join(__dirname, 'shiftbot.html');

    const state = {
        running: false,
        startedAt: new Date().toISOString(),
        lastScanAt: null,
        lastReport: null,
        lastQuickKey: null,
        lastAlertKey: null,
        autoMs: AUTO_MS,
        autoEnabled: String(process.env.SHIFTBOT_AUTO || '1') !== '0'
    };

    function loadReport() {
        try { return JSON.parse(fs.readFileSync(reportFile, 'utf8')); }
        catch (e) { return null; }
    }
    function saveReport(report) {
        try {
            fs.mkdirSync(path.dirname(reportFile), { recursive: true });
            fs.writeFileSync(reportFile, JSON.stringify(report, null, 2), 'utf8');
        } catch (e) { /* reporting must never break the action */ }
    }

    async function checkFiles(ids, allowScan) {
        const wanted = ids && ids.length
            ? TARGETS.filter((t) => ids.indexOf(t.id) !== -1)
            : TARGETS.slice();

        /* Validate the expected file BEFORE deciding to scan. A file can exist
           at the documented path but be stale/wrong inside; that is exactly a
           page/file drift and must trigger the same drive scan as a missing
           file. */
        const items = wanted.map((t) => {
            const item = {
                id: t.id, label: t.label, basename: t.basename,
                expected: t.expected, status: 'missing', foundPath: null,
                checks: [], candidates: []
            };
            try {
                if (fs.existsSync(t.expected)) {
                    const got = readLimited(t.expected);
                    const checks = t.validate(got.text);
                    item.checks = checks;
                    item.status = checks.every((c) => c.pass) ? 'ok' : 'content_mismatch';
                    item.foundPath = t.expected;
                    item.size = got.size;
                    item.truncated = got.truncated;
                }
            } catch (e) {
                item.status = 'error';
                item.checks.push({ label: 'read: ' + e.message, pass: false });
            }
            return item;
        });

        let index = null;
        const needScan = allowScan && items.some((f) => f.status !== 'ok');
        if (needScan && typeof workIndex === 'function') {
            try {
                const raw = await workIndex(true, 30000, false);
                index = raw || null;
            } catch (e) {
                index = { ok: false, error: e.message, files: [] };
            }
        }

        for (let i = 0; i < wanted.length; i++) {
            const t = wanted[i];
            const item = items[i];
            try {
                if (item.status !== 'ok' && index && Array.isArray(index.files)) {
                    const matches = index.files
                        .filter((f) => String(f.name || '').toLowerCase() === t.basename.toLowerCase())
                        .sort((a, b) => candidateScore(b, t.expected) - candidateScore(a, t.expected))
                        .slice(0, 8);
                    for (const c of matches) {
                        const cand = {
                            path: c.path, size: c.size, mtime: c.mtime,
                            score: candidateScore(c, t.expected), valid: false, failed: []
                        };
                        try {
                            const got = readLimited(c.path);
                            const checks = t.validate(got.text);
                            cand.valid = checks.every((x) => x.pass);
                            cand.failed = checks.filter((x) => !x.pass).map((x) => x.label);
                        } catch (e) {
                            cand.failed = ['unreadable: ' + e.message];
                        }
                        item.candidates.push(cand);
                    }
                    const good = item.candidates.filter((c) => c.valid)[0];
                    if (good) {
                        item.status = 'moved';
                        item.foundPath = good.path;
                        item.checks = [{ label: 'found copy passed content validation', pass: true }];
                    }
                }
            } catch (e) {
                item.status = item.status === 'ok' ? 'ok' : 'error';
                item.checks.push({ label: 'read: ' + e.message, pass: false });
            }
        }
        return {
            items: items,
            scan: index ? {
                ran: true,
                ok: index.ok !== false,
                roots: index.roots || [],
                perDrive: index.perDrive || [],
                count: index.count || 0,
                elapsed_ms: index.elapsed_ms || index.ms || null,
                partial: !!index.partial,
                truncated: !!index.truncated,
                error: index.error || null
            } : { ran: false }
        };
    }

    async function checkPorts(ids) {
        const wanted = ids && ids.length
            ? PORT_CHECKS.filter((c) => ids.indexOf(c.id) !== -1)
            : PORT_CHECKS.slice();
        const results = await Promise.all(wanted.map(async (c) => {
            let r, target = c.path;
            if (c.external) {
                const base = publicEndpoint(projectRoot);
                if (!base) {
                    r = { status: 0, headers: {}, body: '', error: 'no web URL in public_endpoints.json', ms: 0 };
                } else {
                    target = base + c.path;
                    r = await fetchUrl(target, 20000);
                }
            } else {
                /* VSCODE0's /api/status can legitimately take ~20-40s when its
                   ffmpeg/scan cache is cold (measured in K:\...\logs\server.log),
                   so a shorter probe reports a live loopback service as down. */
                r = await httpGet(c.port, c.path, 45000);
            }
            let evaluated;
            try { evaluated = c.eval(r); }
            catch (e) { evaluated = { ok: false, detail: 'eval error: ' + e.message }; }
            return {
                id: c.id, label: c.label, port: c.port, path: c.path,
                url: c.external ? target : undefined,
                ok: !!evaluated.ok, detail: evaluated.detail || '',
                status: r.status, ms: r.ms, error: r.error || null
            };
        }));
        return results;
    }

    function keyOf(report) {
        return JSON.stringify({
            files: (report.files || []).map((f) => [f.id, f.status, f.foundPath]),
            ports: (report.ports || []).map((p) => [p.id, p.ok])
        });
    }

    async function runScan(body) {
        if (state.running) return { ok: false, error: 'scan already running' };
        state.running = true;
        const started = Date.now();
        try {
            const b = body || {};
            /* Explicit `targets: []` means "no files", omitted means "all files".
               Same for ports, with `ports: true` as the friendly "all ports". */
            const allTargets = TARGETS.map((t) => t.id);
            const allPorts = PORT_CHECKS.map((c) => c.id);
            const fileIds = b.targets === undefined || b.targets === null
                ? allTargets
                : (Array.isArray(b.targets) ? b.targets : []);
            let portIds;
            if (b.ports === false) portIds = [];
            else if (b.ports === true || b.ports === undefined || b.ports === null) portIds = allPorts;
            else portIds = Array.isArray(b.ports) ? b.ports : [];
            const [filePart, ports] = await Promise.all([
                fileIds.length ? checkFiles(fileIds, b.scanDrives !== false) : Promise.resolve({ items: [], scan: { ran: false } }),
                portIds.length ? checkPorts(portIds) : Promise.resolve([])
            ]);
            const alerts = []
                .concat(filePart.items.filter((f) => f.status !== 'ok').map((f) => ({
                    kind: 'file', id: f.id, label: f.label, status: f.status,
                    expected: f.expected, found: f.foundPath
                })))
                .concat(ports.filter((p) => !p.ok).map((p) => ({
                    kind: 'port', id: p.id, label: p.label, status: 'down',
                    detail: p.detail
                })));

            const bucket = shiftOf(Date.now());
            const report = {
                ok: alerts.length === 0,
                at: new Date().toISOString(),
                bucket: bucket,
                elapsed_ms: Date.now() - started,
                files: filePart.items,
                ports: ports,
                drive_scan: filePart.scan,
                alerts: alerts,
                alert_count: alerts.length
            };
            const key = keyOf(report);
            report.alert_key = key;
            const changed = alerts.length > 0 && key !== state.lastAlertKey;
            report.notified = changed;
            if (changed) {
                const summary = alerts.map((a) =>
                    (a.kind === 'file'
                        ? a.label + ' → ' + a.status + ' (found: ' + (a.found || 'none') + ')'
                        : a.label + ' → down (' + clip(a.detail, 90) + ')')
                ).join(' | ').slice(0, 1200);
                try {
                    appendNote(bucket.date, bucket.shift, 'shiftbot-drift', 'Page/file shift detected: ' + summary, {
                        source: 'shiftbot', actor: 'portal-shiftbot',
                        meta: { alert_count: alerts.length, alerts: alerts.slice(0, 8) }
                    });
                } catch (e) { /* notification must not fail the scan */ }
                try {
                    pushShiftNotification({
                        type: 'shiftbot-drift',
                        kind: 'shiftbot-drift',
                        title: 'Page/file shift ตรงพบ (' + alerts.length + ')',
                        body: summary,
                        date: bucket.date,
                        shift: bucket.shift,
                        window: bucket.window || null,
                        manual: false
                    });
                } catch (e) { /* best effort */ }
                state.lastAlertKey = key;
            }
            if (!alerts.length) state.lastAlertKey = null;

            state.lastReport = report;
            state.lastScanAt = report.at;
            saveReport(report);
            ledger('SHIFTBOT_SCAN', alerts.length ? 'DRIFT' : 'OK',
                alerts.length + ' alert(s) in ' + report.elapsed_ms + 'ms');
            return { ok: true, report: report };
        } finally {
            state.running = false;
        }
    }

    async function quickMonitor() {
        try {
            const missing = TARGETS.filter((t) => {
                try { return !fs.existsSync(t.expected); }
                catch (e) { return true; }
            }).map((t) => t.id);
            const ports = await checkPorts(null);
            const down = ports.filter((p) => !p.ok).map((p) => p.id);
            const key = JSON.stringify({ missing: missing, down: down });
            if (key !== state.lastQuickKey) {
                state.lastQuickKey = key;
                if (missing.length || down.length) {
                    ledger('SHIFTBOT_WATCH', 'DRIFT', 'missing=' + missing.join(',') + ' down=' + down.join(','));
                    await runScan({ targets: missing.length ? missing : null, ports: down.length ? down : null });
                }
            }
        } catch (e) {
            ledger('SHIFTBOT_WATCH', 'ERROR', e.message);
        }
    }

    app.get('/api/shiftbot/status', fileAuth, (req, res) => {
        res.json({
            ok: true,
            service: 'shiftbot',
            version: 1,
            state: {
                running: state.running,
                startedAt: state.startedAt,
                lastScanAt: state.lastScanAt,
                autoEnabled: state.autoEnabled,
                autoMs: state.autoMs
            },
            targets: TARGETS.map((t) => ({ id: t.id, label: t.label, basename: t.basename, expected: t.expected })),
            port_checks: PORT_CHECKS.map((c) => ({ id: c.id, label: c.label, port: c.port, path: c.path, external: !!c.external })),
            report: state.lastReport || loadReport()
        });
    });

    app.post('/api/shiftbot/scan', fileAuth, ownerOnly, async (req, res) => {
        try {
            const result = await runScan(req.body || {});
            if (!result.ok) return res.status(409).json(result);
            res.json(result);
        } catch (e) {
            ledger('SHIFTBOT_SCAN', 'ERROR', e.message);
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post('/api/shiftbot/notify-test', fileAuth, ownerOnly, (req, res) => {
        try {
            const bucket = shiftOf(Date.now());
            const evt = pushShiftNotification({
                type: 'shiftbot-test', kind: 'shiftbot-drift',
                title: 'Shiftbot alert test',
                body: String((req.body || {}).body || 'Shiftbot notification path is live.').slice(0, 500),
                date: bucket.date, shift: bucket.shift, window: bucket.window || null,
                manual: true
            });
            ledger('SHIFTBOT_NOTIFY_TEST', 'SUCCESS', evt.id || 'queued');
            res.json({ ok: true, notification: evt });
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.get('/shiftbot', fileAuth, (req, res) => {
        res.sendFile(pageFile);
    });

    if (state.autoEnabled && typeof setInterval === 'function') {
        const timer = setInterval(quickMonitor, AUTO_MS);
        if (timer && typeof timer.unref === 'function') timer.unref();
    }
}

module.exports = { registerShiftBot, TARGETS, PORT_CHECKS };
