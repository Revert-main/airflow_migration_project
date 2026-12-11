'use strict';
/* The local machine's values, and the local machine's updates.
 *
 * Two things live here and they answer different questions.
 *
 * `raw` exists because every other page on this box is a dashboard: it decides what is
 * worth showing, and a value it decided not to show simply is not available to anyone.
 * When a number is being argued about, the argument needs the number itself — every
 * value, unedited, as plain text, in one block you can read or pipe somewhere. So
 * /api/local/raw is text/plain and deliberately has no formatting to parse around.
 *
 * `firmware` exists because the tools on this machine were installed at different times
 * by different hands, and there was no way to see that. PowerShell came from the Store,
 * Node from an MSI, Ollama from somewhere else, and the scheduled tasks were pointing at
 * a 5.1 that nobody remembered was still there. A page that lists each part, what version
 * it is, and what it would become is the thing that makes that visible.
 *
 * Everything that changes the machine goes through one allowlist and is matched by
 * identity, the same rule the ops page uses. There is no "run this command" endpoint
 * here, because a page that reports the state of a machine should not also be a shell.
 */

const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const PROJECT = path.resolve(__dirname, '..', '..');
const PWSH = 'C:\\Program Files\\PowerShell\\7\\pwsh.exe';

/* Run, never throw. A probe that fails is a value that says "unreadable", not a request
   that fails, because a page that 500s on one dead probe shows nothing about the rest. */
function sh(cmd, timeoutMs) {
    return new Promise((resolve) => {
        execFile('cmd.exe', ['/c', cmd], {
            timeout: timeoutMs || 20000, windowsHide: true,
            maxBuffer: 4 * 1024 * 1024, encoding: 'utf8'
        }, (err, out, errText) => {
            resolve({
                code: err ? (err.code === undefined ? 1 : err.code) : 0,
                out: String(out || '').trim(),
                err: String(errText || '').trim()
            });
        });
    });
}

/* The same contract, but for a file and its own argv: no cmd.exe in the middle.
   cmd was the reason half of these probes read "unreadable" — it eats the quotes
   around -Command "..." before PowerShell ever sees them, and it cannot run a
   path with a space in it without the caller escaping twice. */
function run(file, args, timeoutMs) {
    return new Promise((resolve) => {
        execFile(file, args, {
            timeout: timeoutMs || 20000, windowsHide: true,
            maxBuffer: 4 * 1024 * 1024, encoding: 'utf8'
        }, (err, out, errText) => {
            resolve({
                code: err ? (err.code === undefined ? 1 : err.code) : 0,
                out: String(out || '').trim(),
                err: String(errText || '').trim()
            });
        });
    });
}

/* PowerShell 7 by absolute path: the MSI install is the one this machine trusts,
   so a probe that asks PowerShell a question must not depend on which pwsh PATH
   happens to point at today. */
function shPs(script, timeoutMs) {
    return run(PWSH, ['-NoProfile', '-NonInteractive', '-Command', script], timeoutMs);
}

/* One line out of many, because `node -v` is a version and a warning is not. */
function firstLine(s) {
    return String(s || '').split(/\r?\n/).map(x => x.trim()).filter(Boolean).pop() || '';
}

const gb = (b) => (b / 1024 / 1024 / 1024).toFixed(1) + ' GB';

/* ---------------------------------------------------------------- raw values */

/* The values worth arguing about. Each one is a command and a note on what the answer
   means, because a bare "7.6.6" is not obviously better than "7.6.6 (Store)". */
const PROBES = [
    { key: 'host.name', label: 'ชื่อเครื่อง', cmd: 'echo %COMPUTERNAME%', ms: 8000 },

    /* wmic was removed from Windows (this box is build 29680: `wmic os get ...`
       answers "'wmic' is not recognized"). CIM via PowerShell is the replacement
       Microsoft documents, and it is the same question asked a different way. */
    { key: 'host.os', label: 'ระบบปฏิบัติการ', ms: 15000,
        ps: "$o = Get-CimInstance Win32_OperatingSystem; $o.Caption + ' ' + $o.Version + ' ' + $o.BuildNumber" },
    { key: 'host.uptime', label: 'เปิดมานานแล้ว', ms: 15000,
        ps: "$o = Get-CimInstance Win32_OperatingSystem; 'LastBootUpTime=' + $o.LastBootUpTime.ToString('yyyy-MM-dd HH:mm:ss') + ' up=' + [math]::Round(((Get-Date) - $o.LastBootUpTime).TotalHours, 1) + 'h'" },
    /* KB on purpose: NUMERIC below turns the number into GB by *1024, so both RAM
       values must arrive in kibibytes the way `wmic os get FreePhysicalMemory` gave. */
    { key: 'host.ram.total', label: 'RAM ทั้งเครื่อง', ms: 15000,
        ps: "[int64]((Get-CimInstance Win32_ComputerSystem).TotalPhysicalMemory / 1KB)" },
    { key: 'host.ram.free', label: 'RAM ที่ว่าง', ms: 15000,
        ps: "[int64](Get-CimInstance Win32_OperatingSystem).FreePhysicalMemory" },
    { key: 'host.disk.c', label: 'ดิสก์ C: เหลือ', ms: 15000,
        ps: "$d = Get-CimInstance Win32_LogicalDisk -Filter \"DeviceID='C:'\"; 'FreeSpace=' + $d.FreeSpace + ' Size=' + $d.Size" },

    /* The three powers of the box, side by side. The Store build is still installed and
       still works; it is listed because it is the one that was hanging, and a page that
       hid it would let the same mistake come back. The version probes run the binary
       directly — asking cmd.exe to pass `$PSVersionTable...` through two layers of
       quoting printed the expression instead of its value. */
    { key: 'pwsh.active', label: 'pwsh ที่ PATH ชี้ไป', cmd: 'where pwsh 2>nul', ms: 10000 },
    { key: 'pwsh.msi.version', label: 'PowerShell 7 (MSI)', ms: 25000,
        exec: [PWSH, '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'] },
    { key: 'pwsh.msi.edition', label: 'PowerShell 7 edition', ms: 25000,
        exec: [PWSH, '-NoProfile', '-Command', '$PSVersionTable.PSEdition'] },
    { key: 'pwsh.store.version', label: 'PowerShell (Store)', ms: 30000,
        exec: ['pwsh', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'] },
    { key: 'pwsh.legacy.version', label: 'Windows PowerShell 5.1', ms: 20000,
        exec: ['powershell', '-NoProfile', '-Command', '$PSVersionTable.PSVersion.ToString()'] },
    { key: 'pwsh.tasks', label: 'task ใช้ shell อะไร', ms: 30000,
        ps: "(Get-ScheduledTask | Where-Object { $_.TaskName -match 'SaraInfinity' } | ForEach-Object { $_.TaskName + ' :: ' + (($_.Actions | ForEach-Object { $_.Execute + ' ' + $_.Arguments }) -join ', ') }) -join '; '" },
    { key: 'pwsh.hung', label: 'pwsh ที่ค้างคาอยู่', ms: 15000,
        ps: "(Get-Process pwsh -ErrorAction SilentlyContinue | Measure-Object).Count" },

    { key: 'node.version', label: 'Node.js', cmd: 'node -v', ms: 15000 },
    { key: 'python.version', label: 'Python (venv)', ms: 20000,
        exec: [path.join(PROJECT, '.venv', 'Scripts', 'python.exe'), '-V'] },
    { key: 'winget.version', label: 'winget', cmd: 'winget --version', ms: 25000 },
    { key: 'ollama.version', label: 'Ollama', cmd: 'ollama --version', ms: 20000 },
    { key: 'ollama.models', label: 'โมเดลใน Ollama', cmd: 'ollama list', ms: 25000 },
    { key: 'opencode.version', label: 'opencode', cmd: 'opencode --version', ms: 30000 },
    { key: 'wsl.distros', label: 'WSL distros', cmd: 'wsl -l -v', ms: 30000 },
    /* The Airflow answer comes from Airflow's own API, not from a CLI call in WSL:
       `wsl -e bash -lc airflow version` fails twice over (the venv is not on PATH for
       a login shell, and this box's WSL interop intermittently answers
       "UtilAcceptVsock ... accept4 failed 110"). /api/v2/version is measured from the
       process that is actually serving :8091, and /api/v2/monitor/health is where
       Airflow 3 moved /health — /health itself answers "Moved in Airflow 3". */
    { key: 'airflow.version', label: 'Airflow (ใน WSL)', ms: 20000,
        cmd: 'curl -s -m 15 http://127.0.0.1:8091/api/v2/version' },
    { key: 'airflow.health', label: 'Airflow health (WSL)', ms: 20000,
        cmd: 'curl -s -m 15 http://127.0.0.1:8091/api/v2/monitor/health' },
    { key: 'portal.health', label: 'portal /tools/health', cmd: 'curl -s -m 20 http://127.0.0.1/tools/health', ms: 30000 }
];

/* Bytes and times as bytes and times would be unreadable in a list meant for reading,
   so the two that are always quoted get quoted. Everything else is left exactly as the
   tool printed it — this page's job is to be the unedited answer, not a tidy one. */
const NUMERIC = {
    'host.ram.total': (v) => gb(Number(v) * 1024),
    'host.ram.free': (v) => gb(Number(v) * 1024)
};

async function collect() {
    const values = await Promise.all(PROBES.map(async (p) => {
        /* Three shapes: exec runs a file with its own argv, ps asks PowerShell 7,
           cmd stays for the handful of probes that are genuinely shell one-liners. */
        const r = p.exec ? await run(p.exec[0], p.exec.slice(1), p.ms)
            : p.ps ? await shPs(p.ps, p.ms)
                : await sh(p.cmd, p.ms);
        let text = r.code === 0 ? (r.out || r.err) : ('unreadable: ' + firstLine(r.err) || 'unreadable');
        if (r.code !== 0 && !r.err) text = 'unreadable (exit ' + r.code + ')';
        const num = NUMERIC[p.key];
        if (num && /^\d+$/.test(String(text).trim())) text = num(String(text).trim());
        return { key: p.key, label: p.label, value: String(text).trim(), ok: r.code === 0, ms: r.code === 0 ? undefined : null };
    }));
    return { values };
}

/* Plain text on purpose. This is the endpoint you paste into a chat, a bug report or a
   terminal, and a JSON envelope would have to be unwrapped before any of it is
   readable. Aligned by the widest key so the values line up as a column. */
function asText(values) {
    const keyW = Math.max.apply(null, values.map(v => v.key.length).concat([10]));
    const lines = values.map(v =>
        v.key.padEnd(keyW) + ' = ' + String(v.value).replace(/\r?\n/g, ' \\n ')
    );
    lines.push('');
    lines.push('collected ' + new Date().toISOString() + '  ·  ' + os.hostname());
    return lines.join('\n');
}

/* ------------------------------------------------------------------ firmware */

/* The parts of this machine that make up the local stack, and what would change each
   one. `applies` is the whole safety story: a component without it is reported and
   never touched, because "check whether a newer version exists" and "install it over
   the running system" are different permissions and only some of them are safe to
   grant to a web page. */
const COMPONENTS = [
    {
        id: 'powershell',
        label: 'PowerShell 7',
        pkg: 'Microsoft.PowerShell',
        note: 'ตัวที่ task ใช้อยู่คือ C:\\Program Files\\PowerShell\\7 (MSI) — Store build ยังติดตั้งอยู่แต่ไม่ถูกเรียกแล้ว',
        applies: true
    },
    {
        id: 'ollama',
        label: 'Ollama',
        pkg: 'Ollama.Ollama',
        note: 'อัปเดตตัวรัน ยังดึงโมเดลใหม่ไม่จำเป็น',
        applies: true
    },
    {
        id: 'node',
        label: 'Node.js',
        pkg: 'OpenJS.NodeJS',
        note: 'portal รันด้วย Node',
        applies: true
    },
    {
        id: 'dotnet8',
        label: '.NET Runtime 8',
        pkg: 'Microsoft.DotNet.Runtime.8',
        note: 'ต้องใช้สิทธิ์ผู้ดูแลระบบ',
        applies: false
    },
    {
        id: 'airflow',
        label: 'Apache Airflow (ใน WSL)',
        pkg: null,
        note: 'อัปเดตผ่าน pip ใน WSL — รายงานอย่างเดียว เพราะการอัปเดตข้ามเวอร์ชันทำให้ metadata DB เพี้ยนได้',
        applies: false
    }
];

/* winget prints a table; this reads it. Returns the rows the page shows, and the ids it
   recognised, so "is there an update" is answered by winget rather than by a version
   comparison written here that would drift from what winget actually offers. */
function parseUpgradeTable(text) {
    const rows = [];
    for (const line of String(text || '').split(/\r?\n/)) {
        const t = line.trim();
        if (!t || /^(Name|---|\d+ upgrades|Upgrade|available\.)/i.test(t)) continue;
        /* Four columns separated by runs of spaces. The version and available columns
           may both be absent (an installed-but-unversioned package shows blanks), so
           this splits from the right rather than indexing. */
        const m = t.match(/^(.*?)\s{2,}(\S+)\s{2,}(\S+)\s{2,}(\S+)\s{2,}(\S+)$/);
        if (!m) continue;
        rows.push({ name: m[1].trim(), id: m[2].trim(), version: m[3].trim(), available: m[4].trim(), source: m[5].trim() });
    }
    return rows;
}

const WINGET_BASE = 'winget upgrade --accept-source-agreements --accept-package-agreements --disable-interactivity';

async function firmware() {
    const pending = parseUpgradeTable((await sh(WINGET_BASE, 180000)).out);
    const byId = {};
    for (const r of pending) byId[String(r.id).toLowerCase()] = r;

    const components = await Promise.all(COMPONENTS.map(async (c) => {
        const hit = c.pkg ? byId[c.pkg.toLowerCase()] : null;
        let current = null;
        if (c.id === 'powershell') current = (await sh(`"${PWSH}" -NoProfile -Command "$PSVersionTable.PSVersion.ToString()"`, 25000)).out;
        else if (c.id === 'ollama') current = (await sh('ollama --version', 20000)).out.replace(/^ollama version\s*/i, '');
        else if (c.id === 'node') current = (await sh('node -v', 15000)).out.replace(/^v/i, '');
        else if (c.id === 'airflow') current = (await sh('wsl -d Ubuntu-26.04 -e bash -lc "airflow version 2>/dev/null"', 60000)).out;
        return {
            id: c.id, label: c.label, pkg: c.pkg, note: c.note, applies: !!c.applies,
            current: current || '—',
            available: hit ? hit.available : null,
            from: hit ? hit.version : null,
            /* An update that exists but cannot be applied from here is still an update.
               Reporting it as "nothing to do" would be the same lie as reporting a dead
               probe as a clean one. */
            state: hit ? (c.applies ? 'ready' : 'manual') : 'current'
        };
    }));

    const tracked = COMPONENTS.map(c => String(c.pkg || '').toLowerCase());
    const other = pending.filter(r => tracked.indexOf(String(r.id).toLowerCase()) === -1);
    return { components, other, pendingCount: pending.length };
}

/* --------------------------------------------------------------------- routes */

function registerLocal(o) {
    const app = o.app;
    const fileAuth = o.fileAuth;
    const prefix = o.prefix || '/api/local';

    app.get(prefix + '/raw', fileAuth, async (req, res) => {
        try {
            const d = await collect();
            res.type('text/plain; charset=utf-8').send(asText(d.values));
        } catch (e) {
            res.status(500).type('text/plain').send('raw collection failed: ' + e.message);
        }
    });

    app.get(prefix + '/status', fileAuth, async (req, res) => {
        try {
            res.json(Object.assign({ ok: true }, await collect()));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.get(prefix + '/firmware', fileAuth, async (req, res) => {
        try {
            res.json(Object.assign({ ok: true }, await firmware()));
        } catch (e) {
            res.status(500).json({ ok: false, error: e.message });
        }
    });

    app.post(prefix + '/firmware/apply', fileAuth, (req, res) => {
        const id = String((req.body || {}).id || '');
        const c = COMPONENTS.find(x => x.id === id);
        if (!c) return res.status(400).json({ ok: false, error: 'no such component: ' + id });
        /* Matched by identity, and the second test is the one that matters: a component
           that is not marked applicable is refused here, after the lookup, so adding a
           component for reporting can never accidentally grant it permission. */
        if (!c.applies) {
            return res.status(400).json({ ok: false, error: c.label + ' ต้องอัปเดตเอง — หน้านี้รายงานอย่างเดียว' });
        }
        if (!c.pkg) return res.status(400).json({ ok: false, error: c.id + ' ไม่มีวิธีอัปเดตอัตโนมัติ' });
        const started = Date.now();
        sh(`winget upgrade --id ${c.pkg} --exact --source winget --silent --accept-source-agreements --accept-package-agreements --disable-interactivity`, 900000)
            .then((r) => {
                res.json({
                    ok: r.code === 0, component: c.id, label: c.label,
                    exitCode: r.code, ms: Date.now() - started,
                    output: (r.out || r.err || '').split(/\r?\n/).slice(-25).join('\n'),
                    /* winget needs a UAC prompt for a machine-wide install and this runs
                       without one, so a silent failure is reported as such rather than as
                       "there was no update". */
                    note: r.code !== 0
                        ? 'อาจต้องสิทธิ์ผู้ดูแลระบบ หรือมีอะไรกำลังล็อกไฟล์อยู่ — ดู output ด้านบน'
                        : 'ถ้ามีโปรแกรมกำลังเปิดอยู่ ให้ปิดแล้วกดอัปเดตอีกครั้ง'
                });
            })
            .catch((e) => res.status(500).json({ ok: false, component: c.id, error: e.message }));
    });

    app.get('/local', fileAuth, (req, res) => {
        const f = path.join(__dirname, 'local.html');
        if (fs.existsSync(f)) return res.sendFile(f);
        res.status(404).send('local.html not found at ' + f);
    });
    app.get('/api/local', (req, res) => res.redirect(302, '/local'));
}

module.exports = { registerLocal, collect, asText, firmware, parseUpgradeTable, COMPONENTS, PWSH };
