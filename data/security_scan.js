#!/usr/bin/env node
'use strict';
/* Security scanner v2 — malware / tracking code / privacy + host-surface sweep.
 * v1 (2026-10-18) was signature-only over project + upload dirs; v2 keeps every
 * v1 contract (report path, top-level fields, --trigger, --fix/--no-fix, stdout
 * summary) and adds the checks that actually caught things on this box:
 *   - user dirs  : critical files quarantined, tracker lines stripped (as v1)
 *   - dropped binaries in user dirs are now visible (report-only by default;
 *     /ftp moves real exes on purpose — only a known-bad hash ever quarantines)
 *   - autoruns   : baseline diff, so only NEW/changed Startup+Run entries flag
 *   - schtasks   : baseline diff over non-Microsoft tasks (persistence vector v1 never looked at)
 *   - defender   : live AV posture via Get-MpComputerStatus (+ recent detections)
 *   - listeners  : non-loopback TCP listeners vs baseline (new open port flags)
 *   - trend      : severity counts compared with the previous report
 * Every baseline/backup is additive; nothing is deleted outside data/quarantine.
 * Usage: node data/security_scan.js [--fix] [--no-fix] [--trigger=boot|manual|interval]
 * Report: E:\whoisthis_db\portal\security_scan.json  (+ stdout summary JSON)
 */
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const ROOT = 'C:\\Users\\User\\airflow_migration_project';
const REPORT = 'E:\\whoisthis_db\\portal\\security_scan.json';
const QUARANTINE_DIR = path.join(ROOT, 'data', 'quarantine');
const BASELINE = path.join(ROOT, 'data', 'security_scan_baseline.json');
const BADHASHES = path.join(ROOT, 'data', 'security_scan_badhashes.json');
const MAX_FILE = 2 * 1024 * 1024;
const VERSION = 'security_scan v2 (2026-10-21)';

const PROJECT_ROOTS = [
    path.join(ROOT, 'pages'),
    path.join(ROOT, 'chocolate_server'),
    path.join(ROOT, 'data'),
    path.join(ROOT, 'infinity_api'),
    path.join(ROOT, 'infinity_memory'),
    path.join(ROOT, 'bot_vscode_sim')
];
const USER_ROOTS = [
    path.join(ROOT, 'uploads'),
    'E:\\whoisthis_db\\portal\\mail_attach',
    'E:\\whoisthis_db\\portal\\user_save'
];
const SKIP_DIRS = new Set(['node_modules', '.git', 'quarantine', '__pycache__', '.venv', 'airflow_venv', 'venv', 'tmp']);
const SCAN_EXT = new Set(['.html', '.htm', '.js', '.cjs', '.mjs', '.py', '.ps1', '.bat', '.cmd', '.vbs', '.hta', '.json', '.log']);
const TEXTY = new Set(['.html', '.htm', '.js', '.cjs', '.mjs', '.py', '.ps1', '.bat', '.cmd', '.vbs', '.hta']);
/* Executable-class files are only ever *reported* in user dirs — except on a
   known-bad hash match. The /ftp manager legitimately moves real binaries. */
const BIN_EXT = new Set(['.exe', '.dll', '.scr', '.msi', '.lnk', '.com', '.pif', '.psm1', '.jar']);

const RULES = [
    { id: 'analytics', sev: 'high', cat: 'tracking', repair: 'strip',
        msg: 'analytics/tracker endpoint',
        re: /(google-analytics\.com|googletagmanager\.com|connect\.facebook\.net|mixpanel\.com|hotjar\.com|clarity\.ms|matomo|plausible\.io|posthog\.com|amplitude\.com)/gi },
    { id: 'ext-beacon', sev: 'high', cat: 'tracking', repair: 'strip',
        msg: 'beacon to external host',
        re: /sendBeacon\(\s*['"`]https?:\/\/(?!127\.0\.0\.1|localhost|192\.168\.)/g },
    { id: 'browser-fp', sev: 'high', cat: 'tracking', repair: 'strip',
        msg: 'browser fingerprinting',
        re: /(canvas\.(toDataURL|fingerprint)|createOscillator\(\)[\s\S]{0,80}frequency\.setValueAtTime)/g },
    { id: 'revshell', sev: 'critical', cat: 'malware', repair: 'quarantine',
        msg: 'reverse shell pattern',
        re: /(bash\s+-i\s+>&\s*\/dev\/tcp|\/dev\/tcp\/\d|nc\s+-[a-z]*e\s+\/bin\/(ba)?sh|mimikatz)/i },
    { id: 'ps-enc', sev: 'critical', cat: 'malware', repair: 'quarantine',
        msg: 'encoded/hidden PowerShell',
        re: /(powershell[^\n]{0,80}-(enc|encodedcommand|e)\s+[A-Za-z0-9+\/=]{16,}|powershell[^\n]{0,40}-nop[^\n]{0,40}-w(hidden|inhidden))/i },
    { id: 'dropper', sev: 'critical', cat: 'malware', repair: 'quarantine',
        msg: 'download-and-execute dropper',
        re: /(certutil[^\n]{0,60}-urlcache|curl[^\n]{0,80}\|\s*(ba)?sh|wget[^\n]{0,80}\|\s*(ba)?sh|IEX\s*\(\s*\(New-Object\s+Net\.WebClient)/i },
    { id: 'dl-string', sev: 'high', cat: 'malware', repair: 'report',
        msg: 'downloadstring / bitsadmin / mshta loader',
        re: /(DownloadString\(|DownloadData\(|bitsadmin[^\n]{0,60}\/transfer|mshta[^\n]{0,60}https?:|certutil[^\n]{0,60}-decode)/i },
    { id: 'keylog', sev: 'critical', cat: 'malware', repair: 'quarantine',
        msg: 'keylogger API usage',
        re: /(GetAsyncKeyState|SetWindowsHookEx[^\n]{0,60}WH_KEYBOARD)/i },
    { id: 'miner', sev: 'critical', cat: 'malware', repair: 'quarantine',
        msg: 'crypto miner',
        re: /(coinhive|cryptonight|coinimp|stratum\+tcp:\/\/)/i },
    { id: 'obfuscated-eval', sev: 'medium', cat: 'malware', repair: 'report',
        msg: 'obfuscated eval',
        re: /eval\s*\(\s*(String\.fromCharCode|atob\(|unescape\()/g },
    { id: 'hidden-iframe', sev: 'high', cat: 'injection', repair: 'strip',
        msg: 'hidden external iframe',
        re: /<iframe[^>]+src=["']https?:\/\/[^"']+["'][^>]*>/gi,
        allow: [/src=["']https?:\/\/(localhost|127\.0\.0\.1):8091\//i] },
    { id: 'cookie-exfil', sev: 'high', cat: 'malware', repair: 'report',
        msg: 'possible cookie exfiltration',
        re: /document\.cookie[\s\S]{0,144}(fetch|sendBeacon|XMLHttpRequest)[\s\S]{0,144}https?:\/\/(?!127\.0\.0\.1|localhost|192\.168\.)/i },
    { id: 'exfil-channel', sev: 'high', cat: 'malware', repair: 'report',
        msg: 'throwaway exfil channel',
        re: /(webhook\.site|requestbin|pipedream\.net|ngrok(-free)?\.(io|dev)\/webhook)/i },
    { id: 'ext-script', sev: 'low', cat: 'supply-chain', repair: 'report',
        msg: 'external script include',
        re: /<script[^>]+src=["']https?:\/\/[^"']+["']/gi,
        allow: [/unpkg\.com\/@ruffle-rs\/ruffle/, /youtube\.com\/iframe_api/] },
    { id: 'ip-in-log', sev: 'medium', cat: 'privacy', repair: 'mask',
        msg: 'IP address recorded in log',
        re: /\b\d{1,3}(\.\d{1,3}){3}\b/g,
        /* already-masked and private ranges are not privacy findings — v2 run 1
           re-flagged 8 masked ledgers forever because 0.0.0.0 still matches */
        allow: [/^0\.0\.0\.0$/, /^127\./, /^192\.168\./, /^10\./, /^172\.(1[6-9]|2\d|3[01])\./, /^169\.254\./, /^255\./, /^::1$/],
        onlyFiles: [/(^|[\\/])choco_bridge_ledger\.json$/, /(^|[\\/])debug\.log$/, /login_history\.json$/, /usage_history\.json$/, /register_history\.json$/] }
];

const args = process.argv.slice(2);
const trigger = (args.find(a => a.startsWith('--trigger=')) || '--trigger=manual').split('=')[1];
const doFix = !args.includes('--no-fix');

function readJson(f, dflt) {
    try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return dflt; }
}
function writeJson(f, obj) {
    fs.mkdirSync(path.dirname(f), { recursive: true });
    fs.writeFileSync(f, JSON.stringify(obj, null, 2), 'utf8');
}
function sha256(f) {
    try { return require('crypto').createHash('sha256').update(fs.readFileSync(f)).digest('hex'); }
    catch (e) { return ''; }
}
function psJson(cmd) {
    /* One powershell call, JSON out, never throws — posture data is best-effort. */
    try {
        const out = execSync('powershell -NoProfile -NonInteractive -Command "' + cmd.replace(/"/g, '\\"') + '"',
            { encoding: 'utf8', timeout: 25000, windowsHide: true });
        return JSON.parse(out);
    } catch (e) { return { error: e.message.slice(0, 200) }; }
}

function walk(dir, out) {
    let entries;
    try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch (e) { return out; }
    for (const ent of entries) {
        const full = path.join(dir, ent.name);
        if (ent.isDirectory()) {
            if (SKIP_DIRS.has(ent.name)) continue;
            walk(full, out);
        } else if (ent.isFile()) {
            out.push(full);
        }
    }
    return out;
}

function isUserFile(f) {
    const n = path.normalize(f);
    return USER_ROOTS.some(r => n.startsWith(path.normalize(r) + path.sep));
}

function quarantineFile(f, why) {
    try {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const rel = path.join(ts, path.basename(f));
        const dest = path.join(QUARANTINE_DIR, rel);
        fs.mkdirSync(path.dirname(dest), { recursive: true });
        fs.copyFileSync(f, dest);
        fs.unlinkSync(f);
        return { action: 'quarantined', to: path.join('data', 'quarantine', rel), why };
    } catch (e) {
        return { action: 'quarantine-failed', error: e.message };
    }
}

function stripLines(f, lines) {
    try {
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const bakDir = path.join(QUARANTINE_DIR, ts);
        fs.mkdirSync(bakDir, { recursive: true });
        const bak = path.join(bakDir, path.basename(f) + '.bak');
        const text = fs.readFileSync(f, 'utf8');
        fs.writeFileSync(bak, text, 'utf8');
        const arr = text.split('\n');
        for (const ln of lines) {
            if (ln - 1 >= 0 && ln - 1 < arr.length) arr[ln - 1] = '';
        }
        fs.writeFileSync(f, arr.join('\n'), 'utf8');
        return { action: 'stripped', removed: lines.length, backup: path.join('data', 'quarantine', ts, path.basename(f) + '.bak') };
    } catch (e) {
        return { action: 'strip-failed', error: e.message };
    }
}

function maskIps(f) {
    try {
        const text = fs.readFileSync(f, 'utf8');
        const masked = text.replace(/\b\d{1,3}(\.\d{1,3}){3}\b/g, '0.0.0.0');
        if (masked === text) return { action: 'none' };
        const ts = new Date().toISOString().replace(/[:.]/g, '-');
        const bakDir = path.join(QUARANTINE_DIR, ts);
        fs.mkdirSync(bakDir, { recursive: true });
        fs.writeFileSync(path.join(bakDir, path.basename(f) + '.bak'), text, 'utf8');
        fs.writeFileSync(f, masked, 'utf8');
        return { action: 'masked-ips' };
    } catch (e) {
        return { action: 'mask-failed', error: e.message };
    }
}

function scanFile(f, badhashes) {
    const findings = [];
    // never flag ourselves or test/verify scripts (their source contains the signature text)
    const base = path.basename(f);
    if (path.resolve(f) === __filename) return findings;
    /* ROOT is F:\... (a junction to C:\...) while this process runs from C:\...,
       so path.resolve alone never matches — compare realpath or we strip our own RULES. */
    try {
        if (fs.realpathSync(f) === fs.realpathSync(__filename)) return findings;
    } catch (e) { /* fall through to basename check below */ }
    if (base === 'security_scan.js') return findings;
    if (/^verify_.*\.js$/.test(base)) return findings;
    let ext = path.extname(f).toLowerCase();
    const userDir = isUserFile(f);
    let st = null;
    try { st = fs.statSync(f); } catch (e) { return findings; }
    if (st.size > MAX_FILE) return findings;
    /* v2: dropped binary in a user-uploadable dir — report, hash-match quarantines. */
    if (BIN_EXT.has(ext) && userDir) {
        const h = sha256(f);
        const known = badhashes.includes(h);
        const action = known ? (doFix ? 'quarantine' : 'report') : 'report';
        findings.push({ file: f, rule: 'user-binary', cat: 'dropped-binary',
            sev: known ? 'critical' : 'high',
            msg: known ? 'binary matches known-bad hash' : 'executable in user-uploadable dir',
            hit: ext + ' ' + (st.size + ' bytes'), sha256: h, action });
        if (action === 'quarantine') {
            const r = quarantineFile(f, 'known-bad hash ' + h.slice(0, 12));
            findings.forEach(x => { x.action = r.action; if (r.error) x.error = r.error; if (r.to) x.to = r.to; });
        }
        return findings;
    }
    if (!SCAN_EXT.has(ext)) return findings;
    let text = null;
    try {
        const buf = fs.readFileSync(f);
        if (buf.includes(0)) return findings; // binary
        text = buf.toString('utf8');
    } catch (e) { return findings; }
    const lines = text.split('\n');
    const stripSet = new Set();
    let quarantine = false;
    let hasMask = false;
    for (const rule of RULES) {
        if (rule.onlyFiles && !rule.onlyFiles.some(rx => rx.test(f))) continue;
        for (let i = 0; i < lines.length; i++) {
            const line = lines[i];
            if (line.length > 8000) continue;
            rule.re.lastIndex = 0;
            const m = rule.re.exec(line);
            if (!m) continue;
            if (rule.allow && rule.allow.some(rx => rx.test(m[0]))) continue;
            let action = 'report';
            if (rule.repair === 'quarantine') action = userDir ? 'quarantine' : 'report';
            else if (rule.repair === 'strip') action = 'strip';
            else if (rule.repair === 'mask') action = 'mask';
            findings.push({ file: f, line: i + 1, rule: rule.id, cat: rule.cat, sev: rule.sev, msg: rule.msg, hit: String(m[0]).slice(0, 80), action });
            if (action === 'strip') stripSet.add(i + 1);
            if (action === 'quarantine') quarantine = true;
            if (action === 'mask') hasMask = true;
        }
        rule.re.lastIndex = 0;
    }
    if (!findings.length) return findings;
    if (doFix) {
        if (quarantine) {
            const r = quarantineFile(f, 'critical security pattern');
            findings.forEach(x => { if (x.action === 'quarantine') x.action = r.action; if (r.error) x.error = r.error; if (r.to) x.to = r.to; });
        } else if (stripSet.size) {
            const r = stripLines(f, Array.from(stripSet).sort((a, b) => a - b));
            findings.forEach(x => { if (x.action === 'strip') x.action = r.action; if (r.backup) x.backup = r.backup; if (r.error) x.error = r.error; });
        } else if (hasMask) {
            const r = maskIps(f);
            findings.forEach(x => { if (x.action === 'mask') x.action = r.action; });
        }
    }
    return findings;
}

/* Autoruns + scheduled tasks as baseline-diffed surfaces. The baseline is seeded
   on first run (everything accepted as known); afterwards only new/changed
   entries are findings — a list without a baseline reports the same 40 entries
   every time and buries the one that matters. */
function autorunChecks(baseline) {
    const found = [];
    const dirs = [
        path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
        path.join(process.env.ProgramData || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'StartUp')
    ];
    for (const d of dirs) {
        try {
            for (const name of fs.readdirSync(d)) {
                const full = path.join(d, name);
                let h = '';
                try { h = sha256(full); } catch (e) { /* dir */ }
                found.push({ where: 'startup-folder', dir: d, name, sha256: h });
            }
        } catch (e) { /* missing dir is fine */ }
    }
    for (const hive of ['HKCU', 'HKLM']) {
        try {
            const out = execSync('reg query "' + hive + '\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" 2>nul',
                { encoding: 'utf8', timeout: 10000, windowsHide: true });
            out.split('\n').slice(1).forEach(l => {
                const t = l.trim();
                if (t && t.includes('REG_')) found.push({ where: hive + '\\Run', entry: t.slice(0, 200) });
            });
        } catch (e) { /* ignore */ }
    }
    const prev = baseline.autoruns || [];
    const prevKey = (x) => x.where + '|' + (x.name || x.entry || '');
    const prevMap = new Map(prev.map(x => [prevKey(x), x]));
    const seeded = !!baseline.autoruns;
    const changes = [];
    for (const x of found) {
        const old = prevMap.get(prevKey(x));
        if (!old) changes.push({ kind: 'new', ...x });
        else if (x.sha256 && old.sha256 && x.sha256 !== old.sha256) changes.push({ kind: 'changed-hash', ...x, old_sha256: old.sha256 });
    }
    return { found, changes, seeded };
}

function taskChecks(baseline) {
    let rows = [];
    try {
        const out = execSync('schtasks /query /fo csv /v 2>nul', { encoding: 'utf8', timeout: 40000, windowsHide: true, maxBuffer: 8 * 1024 * 1024 });
        rows = out.split('\n').slice(1).map(l => {
            /* csv: "host","name","next run","status","logon mode","last result",... — name is column 1 */
            const m = l.match(/"([^"]*)","([^"]*)"/);
            return m ? m[2] : '';
        }).filter(Boolean);
    } catch (e) { return { error: e.message.slice(0, 160) }; }
    /* Microsoft's own tasks are noise; this box's own fleet is the surface. */
    const mine = rows.filter(n => !/^\\Microsoft\\/.test(n) && !/^Microsoft /.test(n));
    const prev = baseline.tasks || [];
    const seeded = !!baseline.tasks;
    const prevSet = new Set(prev);
    /* Only entries beyond the accepted baseline flag: a list without a baseline
       reports the same rows every run and buries the one that matters. */
    const added = seeded ? mine.filter(n => !prevSet.has(n)) : [];
    return { count: mine.length, added, seeded, mine };
}

function listenerChecks(baseline) {
    let listeners = [];
    try {
        const out = execSync('powershell -NoProfile -NonInteractive -Command "Get-NetTCPConnection -State Listen | Select-Object -Property LocalAddress,LocalPort,OwningProcess | ConvertTo-Json -Compress"', {
            encoding: 'utf8', timeout: 25000, windowsHide: true });
        let j = JSON.parse(out);
        if (!Array.isArray(j)) j = [j];
        listeners = j.filter(x => x && x.LocalPort > 0).map(x => ({
            addr: String(x.LocalAddress), port: Number(x.LocalPort), pid: Number(x.OwningProcess)
        }));
    } catch (e) { return { error: e.message.slice(0, 160) }; }
    const exposed = listeners.filter(x => x.addr !== '127.0.0.1' && x.addr !== '::1');
    const prev = baseline.listeners || [];
    const seeded = !!baseline.listeners;
    const prevSet = new Set(prev);
    const key = (x) => x.addr + ':' + x.port;
    const added = seeded ? exposed.filter(x => !prevSet.has(key(x))) : [];
    return { total: listeners.length, exposed_count: exposed.length, exposed, added, seeded };
}

function defenderChecks() {
    const st = psJson('$c = Get-MpComputerStatus; [pscustomobject]@{ rtp = $c.RealTimeProtectionEnabled; av = $c.AntivirusEnabled; as = $c.AntispywareEnabled; am = $c.AMServiceEnabled; bt = $c.BehaviorMonitorEnabled; ioav = $c.IoavProtectionEnabled; nip = $c.NISEnabled; last_quick = $c.QuickScanEndTime; last_full = $c.FullScanEndTime; sig_age_days = [math]::Round(((Get-Date) - $c.AntivirusSignatureLastUpdated).TotalDays,1) } | ConvertTo-Json -Compress');
    const det = psJson("(Get-MpThreatDetection | Sort-Object InitialDetectionTime -Descending | Select-Object -First 5 | ForEach-Object { $_.ThreatID.ToString() + '|' + $_.InitialDetectionTime.ToString('s') }) | ConvertTo-Json -Compress");
    return { status: st, recent_detections: det };
}

function main() {
    const t0 = Date.now();
    const prevReport = readJson(REPORT, null);
    const baseline = readJson(BASELINE, {});
    const seeding = !baseline.autoruns;   // first run accepts the known world as baseline
    const badhashesObj = readJson(BADHASHES, {});
    const badhashes = Array.isArray(badhashesObj) ? badhashesObj : (badhashesObj.hashes || []);

    const files = [];
    for (const r of PROJECT_ROOTS.concat(USER_ROOTS)) walk(r, files);
    const findings = [];
    let scanned = 0;
    for (const f of files) {
        scanned++;
        try { findings.push.apply(findings, scanFile(f, badhashes)); } catch (e) { /* per-file */ }
    }

    const autoruns = autorunChecks(baseline);
    for (const ch of (seeding ? [] : autoruns.changes)) {   // run 1 seeds; it does not flag the known world
        findings.push({ file: ch.dir ? path.join(ch.dir, ch.name || '') : (ch.entry || ''), rule: 'autorun-new',
            cat: 'persistence', sev: ch.kind === 'changed-hash' ? 'high' : 'medium',
            msg: ch.kind === 'changed-hash' ? 'autorun target hash changed' : 'new autorun entry',
            hit: (ch.where + ' ' + (ch.name || ch.entry || '')).slice(0, 120), action: 'report' });
    }
    const tasks = taskChecks(baseline);
    for (const tname of (tasks.added || [])) {
        findings.push({ file: tname, rule: 'task-new', cat: 'persistence', sev: 'medium',
            msg: 'new scheduled task (not in baseline)', hit: tname.slice(0, 120), action: 'report' });
    }
    const listeners = listenerChecks(baseline);
    for (const l of (listeners.added || [])) {
        findings.push({ file: l.addr + ':' + l.port, rule: 'port-new', cat: 'exposure', sev: 'high',
            msg: 'new non-loopback listener (pid ' + l.pid + ')', hit: l.addr + ':' + l.port, action: 'report' });
    }
    const defender = defenderChecks();
    if (defender.status && defender.status.rtp === false) {
        findings.push({ file: 'Windows Defender', rule: 'defender-rtp-off', cat: 'posture', sev: 'high',
            msg: 'real-time protection disabled', hit: 'RealTimeProtectionEnabled=false', action: 'report' });
    }
    if (defender.status && defender.status.av === false) {
        findings.push({ file: 'Windows Defender', rule: 'defender-av-off', cat: 'posture', sev: 'critical',
            msg: 'antivirus disabled', hit: 'AntivirusEnabled=false', action: 'report' });
    }
    if (defender.status && typeof defender.status.sig_age_days === 'number' && defender.status.sig_age_days > 7) {
        findings.push({ file: 'Windows Defender', rule: 'defender-sig-stale', cat: 'posture', sev: 'medium',
            msg: 'AV signatures ' + defender.status.sig_age_days + ' days old', hit: String(defender.status.sig_age_days) + 'd', action: 'report' });
    }
    if (Array.isArray(defender.recent_detections) && defender.recent_detections.length) {
        findings.push({ file: 'Windows Defender', rule: 'defender-detections', cat: 'posture', sev: 'high',
            msg: 'recent Defender detections', hit: defender.recent_detections.slice(0, 3).join(' ; ').slice(0, 120), action: 'report' });
    }

    /* First run seeds the baseline instead of flagging the whole known world. */
    if (seeding && doFix) {
        writeJson(BASELINE, {
            autoruns: autoruns.found,
            tasks: (tasks.error ? [] : (tasks.mine || [])),
            listeners: (listeners.exposed || []).map(x => x.addr + ':' + x.port),
            seeded_at: new Date().toISOString()
        });
    }

    const count = (sev) => findings.filter(x => x.sev === sev).length;
    const actions = {};
    findings.forEach(x => { actions[x.action] = (actions[x.action] || 0) + 1; });
    const cur = { critical: count('critical'), high: count('high'), medium: count('medium'), low: count('low') };
    let trend = null;
    if (prevReport && prevReport.scanned_at) {
        trend = {
            vs: prevReport.scanned_at,
            critical: cur.critical - (prevReport.critical || 0),
            high: cur.high - (prevReport.high || 0),
            medium: cur.medium - (prevReport.medium || 0),
            low: cur.low - (prevReport.low || 0)
        };
    }
    const report = {
        ok: true,
        version: VERSION,
        trigger,
        fix_enabled: doFix,
        scanned_files: scanned,
        critical: cur.critical,
        high: cur.high,
        medium: cur.medium,
        low: cur.low,
        findings,
        autoruns: autoruns.found,
        autorun_count: autoruns.found.length,
        autorun_changes: autoruns.changes,
        tasks_new: tasks.added || [],
        tasks_count: tasks.count,
        listeners,
        defender,
        trend,
        baseline_seeded: seeding,
        actions,
        duration_ms: Date.now() - t0,
        scanned_at: new Date().toISOString()
    };
    try {
        fs.mkdirSync(path.dirname(REPORT), { recursive: true });
        fs.writeFileSync(REPORT, JSON.stringify(report, null, 2), 'utf8');
    } catch (e) {
        report.ok = false;
        report.report_error = e.message;
    }
    /* v1 printed ok:true here even when the report write failed — the portal then
       showed a healthy scanner that had saved nothing. */
    console.log(JSON.stringify({
        ok: report.ok, version: VERSION, trigger, scanned, critical: cur.critical, high: cur.high,
        medium: cur.medium, low: cur.low, autoruns: autoruns.found.length,
        autorun_changes: autoruns.changes.length, tasks_new: (tasks.added || []).length,
        listeners_new: (listeners.added || []).length, trend,
        actions, duration_ms: report.duration_ms
    }));
}

main();

// time: real 2026-12-26T13:03:20.376Z  |  warped 2026-12-26T13:03:21.411Z (+00:00:00.856)  |  5.0x  |  saved 0.856s  |  real 00:00:00.428  |  modelled 00:00:01.284  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
