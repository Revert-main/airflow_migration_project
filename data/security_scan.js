#!/usr/bin/env node
'use strict';
/* Security scanner โ€” malware / tracking code / privacy sweep for the local portal.
 * Scans project code + every user-uploadable space, auto-repairs where safe:
 *   - user dirs  : critical files are quarantined, tracker lines are stripped
 *   - project code: tracker lines stripped (with backup), critical findings reported only
 *   - autoruns   : report-only (Startup folders + Run keys)
 * Usage: node data/security_scan.js [--fix] [--no-fix] [--trigger=boot|manual|interval]
 * Report: E:\whoisthis_db\portal\security_scan.json  (+ stdout summary JSON)
 */
const fs = require('fs');
const path = require('path');
const { execSync, spawnSync } = require('child_process');

const ROOT = 'C:\\Users\\User\\airflow_migration_project';
const REPORT = 'E:\\whoisthis_db\\portal\\security_scan.json';
const QUARANTINE_DIR = path.join(ROOT, 'data', 'quarantine');
const MAX_FILE = 2 * 1024 * 1024;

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
        re: /document\.cookie[\s\S]{0,140}(fetch|sendBeacon|XMLHttpRequest)[\s\S]{0,140}https?:\/\/(?!127\.0\.0\.1|localhost|192\.168\.)/i },
    { id: 'ext-script', sev: 'low', cat: 'supply-chain', repair: 'report',
        msg: 'external script include',
        re: /<script[^>]+src=["']https?:\/\/[^"']+["']/gi,
        allow: [/unpkg\.com\/@ruffle-rs\/ruffle/, /youtube\.com\/iframe_api/] },
    { id: 'ip-in-log', sev: 'medium', cat: 'privacy', repair: 'mask',
        msg: 'IP address recorded in log',
        re: /\b\d{1,3}(\.\d{1,3}){3}\b/g,
        onlyFiles: [/(^|[\\/])choco_bridge_ledger\.json$/, /(^|[\\/])debug\.log$/, /login_history\.json$/, /usage_history\.json$/, /register_history\.json$/] }
];

const args = process.argv.slice(2);
const trigger = (args.find(a => a.startsWith('--trigger=')) || '--trigger=manual').split('=')[1];
const doFix = !args.includes('--no-fix');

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

function scanFile(f) {
    const findings = [];
    // never flag ourselves or test/verify scripts (their source contains the signature text)
    const base = path.basename(f);
    if (path.resolve(f) === __filename) return findings;
    if (/^verify_.*\.js$/.test(base)) return findings;
    let ext = path.extname(f).toLowerCase();
    let text = null;
    try {
        const st = fs.statSync(f);
        if (st.size > MAX_FILE) return findings;
        const buf = fs.readFileSync(f);
        if (!TEXTY.has(ext)) {
            if (!SCAN_EXT.has(ext)) return findings;
            if (buf.includes(0)) return findings; // binary
            text = buf.toString('utf8');
        } else {
            if (buf.includes(0)) return findings;
            text = buf.toString('utf8');
        }
    } catch (e) { return findings; }
    const lines = text.split('\n');
    const stripSet = new Set();
    let quarantine = false;
    let hasMask = false;
    for (const rule of RULES) {
        if (rule.onlyFiles && !rule.onlyFiles.some(rx => rx.test(f))) continue;
        const userDir = isUserFile(f);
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

function autorunChecks() {
    const found = [];
    const dirs = [
        path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Startup'),
        path.join(process.env.ProgramData || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'StartUp')
    ];
    for (const d of dirs) {
        try {
            for (const name of fs.readdirSync(d)) {
                found.push({ where: 'startup-folder', dir: d, name });
            }
        } catch (e) { /* missing dir is fine */ }
    }
    try {
        const out = execSync('reg query "HKCU\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" 2>nul', { encoding: 'utf8', timeout: 10000 });
        out.split('\n').slice(1).forEach(l => {
            const t = l.trim();
            if (t && t.includes('REG_')) found.push({ where: 'HKCU\\Run', entry: t.slice(0, 200) });
        });
    } catch (e) { /* ignore */ }
    try {
        const out = execSync('reg query "HKLM\\Software\\Microsoft\\Windows\\CurrentVersion\\Run" 2>nul', { encoding: 'utf8', timeout: 10000 });
        out.split('\n').slice(1).forEach(l => {
            const t = l.trim();
            if (t && t.includes('REG_')) found.push({ where: 'HKLM\\Run', entry: t.slice(0, 200) });
        });
    } catch (e) { /* ignore */ }
    return found;
}

function main() {
    const t0 = Date.now();
    const files = [];
    for (const r of PROJECT_ROOTS.concat(USER_ROOTS)) walk(r, files);
    const findings = [];
    let scanned = 0;
    for (const f of files) {
        scanned++;
        try { findings.push.apply(findings, scanFile(f)); } catch (e) { /* per-file */ }
    }
    const autoruns = autorunChecks();
    const count = (sev) => findings.filter(x => x.sev === sev).length;
    const actions = {};
    findings.forEach(x => { actions[x.action] = (actions[x.action] || 0) + 1; });
    const report = {
        ok: true,
        trigger,
        fix_enabled: doFix,
        scanned_files: scanned,
        critical: count('critical'),
        high: count('high'),
        medium: count('medium'),
        low: count('low'),
        findings,
        autoruns,
        autorun_count: autoruns.length,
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
    console.log(JSON.stringify({
        ok: true, trigger, scanned, critical: report.critical, high: report.high,
        medium: report.medium, low: report.low, autoruns: report.autorun_count,
        actions, duration_ms: report.duration_ms
    }));
}

main();

// time: real 2026-10-07T10:36:26.140Z  |  warped 2026-10-07T10:36:26.577Z (+00:00:00.349)  |  5.0x  |  saved 0.349s  |  real 00:00:00.175  |  modelled 00:00:00.524  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
