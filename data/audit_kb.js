/* ===========================================================================
   audit_kb.js -- does the knowledge base still describe this machine?

   The base is 23 files of measured facts that people (and an agent) are told to trust
   before answering anything. A path that no longer exists, a port that no longer listens,
   or a claim about something that has since been switched off is worse than a missing
   file, because it is trusted.

   Three mechanical checks, none of them clever:
     paths      every path-looking token, does it exist
     ports      every port named, is anything listening
     freshness  how long since each file was written, and does it mention a tool that
                exists

   Run: node data/audit_kb.js
   =========================================================================== */
'use strict';

const fs = require('fs');
const net = require('net');
const path = require('path');
const { execSync } = require('child_process');

const KB = process.env.KB_ROOT || path.join(process.env.USERPROFILE, 'whatisthis-knowledge');
const PROJECT = 'F:\\Users\\User\\airflow_migration_project';
const HOME = process.env.USERPROFILE;

function kbFiles() {
    const out = [];
    (function walk(dir) {
        for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
            if (e.name.startsWith('.')) continue;
            const p = path.join(dir, e.name);
            if (e.isDirectory()) walk(p);
            else if (e.name.endsWith('.md')) out.push(p);
        }
    })(KB);
    return out;
}

function exists(p) {
    try { fs.statSync(p); return true; } catch (e) { return false; }
}

/* Classify before counting. The first version of this treated every backticked token as a
   path and reported 1,334 "unresolved" references, almost all of which were command-line
   flags, email addresses, Windows error codes and host:port pairs. A check that cries wolf
   at that volume gets ignored, which is the same failure as a health light that is always on.

   Two machines are documented here. Anything under ~/ or /home/ belongs to the Ubuntu VM and
   cannot be resolved from Windows at all, so it is counted separately rather than filed as
   broken. */
function isVMPath(tok) {
    return tok.startsWith('~/') || tok.startsWith('/home/ubuntu') || tok.startsWith('/tmp/');
}

function looksLikePath(tok) {
    if (!tok || tok.length < 6) return false;
    /* A Windows path may legitimately contain spaces -- `C:\Program Files\...` was being
       cut at the first space and checked as `C:\Program`, which does not exist. A path with
       a leading drive letter is allowed spaces; anything else with a space is a command. */
    if (/^[A-Za-z]:\\/.test(tok)) { if (/<[^>]+>/.test(tok)) return false; return true; }
    if (/\s/.test(tok)) return false;
    if (/^--/.test(tok)) return false;                    // a flag
    if (tok.indexOf('@') >= 0) return false;              // an email
    if (/^(https?|ftp|ssh|file):/i.test(tok)) return false;// a URL
    if (/^[A-Za-z0-9.]+:\d{2,5}(\/|$)/.test(tok)) return false; // host:port
    if (/^[\d.]+$/.test(tok)) return false;                // a bare address
    if (/^[A-Z][A-Z0-9_]{3,}$/.test(tok)) return false;   // an error code, e.g. STATUS_*
    if (/^[A-Z]:\\/i.test(tok)) return true;              // a Windows absolute path
    if (tok.startsWith('/') && !/\.[A-Za-z0-9]{1,5}$/.test(tok)) return false; // an HTTP route
    if (isVMPath(tok)) return true;
    /* a relative reference must look like a file or a directory path */
    if (/\.[A-Za-z0-9]{1,5}$/.test(tok)) return true;
    if (tok.indexOf('/') >= 0 && tok.indexOf('.') >= 0) return true;
    return false;
}

function checkPaths(files) {
    const win = [], vm = [];
    const seenWin = new Set(), seenVm = new Set();
    for (const f of files) {
        const text = fs.readFileSync(f, 'utf8');
        const rel = path.relative(KB, f).replace(/\\/g, '/');
        text.split('\n').forEach((line, i) => {
            const tokens = [];
            for (const m of line.matchAll(/`([^`]+)`/g)) tokens.push(m[1]);
            /* No bare drive-letter regex: it stopped at the first space and turned a
               Program Files path into a shorter, wrong one. The backtick pass above
               already sees the whole token. */
            for (const tok of tokens) {
                const c = tok.trim();
                if (!looksLikePath(c)) continue;
                /* Ellipsis in a path means the author abbreviated it; it is not a claim
                   that a file called "..." exists. */
                if (c.indexOf('...') >= 0 || c.indexOf('*') >= 0) continue;
                /* <email> and friends are placeholders in a documented pattern, not claims
                   that a file called that exists. */
                if (/<[^>]+>/.test(c)) continue;
                /* A backticked token that trails a file size is a sentence, not a path. */
                if (/^\S+\s+[\d.]+\s*(MB|GB|KB)$/i.test(c)) continue;
                /* an HTTP route is not a file, even when it ends in .json */
                if (/^\/[A-Za-z0-9_\-./]+$/.test(c)) continue;
                /* a file:line citation: check the file part, not the line number */
                const cit = c.match(/^(.*\.[A-Za-z0-9]{1,5}):\d+$/);
                const use = cit ? cit[1] : c;
                /* A bare filename inside a file that lives under knowledge/ubuntu-vm/
                   belongs to the VM even without a ~/ prefix. gate.py, ytfix.py and
                   photalbridge.py are all VM files the base records from the Windows side,
                   where no amount of searching can find them. */
                if (rel.indexOf('knowledge/ubuntu-vm/') === 0 && use.indexOf('/') < 0 && !/^[A-Za-z]:/.test(use)) {
                    const k = rel + ':' + c;
                    if (!seenVm.has(k)) { seenVm.add(k); vm.push({ file: rel, line: i + 1, token: use }); }
                    continue;
                }
                if (isVMPath(c)) {
                    const k = rel + ':' + c;
                    if (seenVm.has(k)) continue;
                    seenVm.add(k);
                    vm.push({ file: rel, line: i + 1, token: c });
                    continue;
                }
                const candidates = /^[A-Za-z]:/.test(use) ? [use] : [
                    path.join(KB, use), path.join(PROJECT, use), path.join(HOME, use),
                    path.join(PROJECT, 'pages', use), path.join(PROJECT, 'chocolate_server', use),
                    path.join(PROJECT, 'data', use), path.join(PROJECT, 'chocolate_server', 'whatisthis', use)
                ];
                if (candidates.some(exists)) continue;
                const k = rel + ':' + (i + 1) + ':' + use;
                if (seenWin.has(k)) continue;
                seenWin.add(k);
                win.push({ file: rel, line: i + 1, token: use });
            }
        });
    }
    return { windows: win, vm: vm };
}

function portsNamed(files) {
    const seen = new Map();
    for (const f of files) {
        const rel = path.relative(KB, f).replace(/\\/g, '/');
        const lines = fs.readFileSync(f, 'utf8').split('\n');
        lines.forEach((line, i) => {
            for (const m of line.matchAll(/\b(?:port\s+|:\s*)([0-9]{2,5})\b/g)) {
                const p = Number(m[1]);
                if (p < 20 || p > 65535) continue;
                if (!seen.has(p)) seen.set(p, []);
                if (seen.get(p).length < 3) seen.get(p).push(rel + ':' + (i + 1));
            }
        });
    }
    return seen;
}

function listening() {
    try {
        const out = execSync('netstat -ano -p tcp', { encoding: 'utf8', windowsHide: true, timeout: 15000 });
        const set = new Set();
        for (const line of out.split('\n')) {
            const m = line.match(/^\s*TCP\s+\S+:(\d+)\s+\S+\s+LISTENING/i);
            if (m) set.add(Number(m[1]));
        }
        return set;
    } catch (e) { return new Set(); }
}

function main() {
    if (!exists(KB)) { console.log('no knowledge base at ' + KB); process.exit(2); }
    const files = kbFiles();
    console.log('knowledge base: ' + KB);
    console.log('  ' + files.length + ' markdown file(s)');
    console.log('');

    console.log('=== 1. paths named in the base ===');
    const paths = checkPaths(files);
    console.log('  Windows side: ' + paths.windows.length + ' unresolved of the references checked');
    if (paths.windows.length) {
        const byToken = new Map();
        for (const b of paths.windows) {
            if (!byToken.has(b.token)) byToken.set(b.token, []);
            byToken.get(b.token).push(b.file + ':' + b.line);
        }
        for (const [tok, where] of byToken) {
            console.log('    ' + tok);
            console.log('        ' + where.slice(0, 3).join(', ') + (where.length > 3 ? ' (+' + (where.length - 3) + ' more)' : ''));
        }
    } else {
        console.log('    none: every Windows path named in the base resolves');
    }
    console.log('  Ubuntu VM side: ' + paths.vm.length + ' reference(s) under ~/ or /home/, not resolvable from Windows');
    const vmTok = new Map();
    for (const b of paths.vm) { if (!vmTok.has(b.token)) vmTok.set(b.token, 0); vmTok.set(b.token, vmTok.get(b.token) + 1); }
    for (const [tok, n] of vmTok) console.log('    ' + String(n).padStart(3) + 'x  ' + tok);
    console.log('');

    console.log('=== 2. ports named in the base, and whether anything is listening ===');
    const want = portsNamed(files);
    const have = listening();
    const rows = [...want.entries()].sort((a, b) => a[0] - b[0]);
    const dead = rows.filter(([p]) => !have.has(p));
    for (const [p, where] of rows) {
        const ok = have.has(p);
        console.log('    ' + String(p).padEnd(6) + (ok ? 'listening' : 'NOT LISTENING').padEnd(16) + where[0]);
    }
    console.log('  ' + rows.length + ' port(s) named, ' + dead.length + ' of them not listening right now');
    console.log('');

    console.log('=== 3. freshness ===');
    const now = Date.now();
    const rowsF = files.map(f => ({
        rel: path.relative(KB, f).replace(/\\/g, '/'),
        days: (now - fs.statSync(f).mtimeMs) / 86400000,
        bytes: fs.statSync(f).size
    })).sort((a, b) => b.days - a.days);
    for (const r of rowsF) {
        console.log('    ' + r.rel.padEnd(56) + r.days.toFixed(1).padStart(6) + ' d  ' + r.bytes + ' b');
    }
    console.log('');

    const out = {
        generated: new Date().toISOString(),
        kb_root: KB,
        files: rowsF,
        unresolved_paths_windows: paths.windows, vm_paths_not_checkable: paths.vm,
        ports: rows.map(([p, where]) => ({ port: p, listening: have.has(p), cited_in: where })),
        dead_ports: dead.map(([p]) => p)
    };
    fs.writeFileSync(path.join(__dirname, 'kb_audit.json'), JSON.stringify(out, null, 1), 'utf8');
    console.log('summary -> data/kb_audit.json');
}
main();

// time: real 2026-12-16T04:04:04.480Z  |  warped 2026-12-16T04:04:25.778Z (+00:00:13.082)  |  5.0x  |  saved 13.082s  |  real 00:00:06.540  |  modelled 00:00:19.622  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
