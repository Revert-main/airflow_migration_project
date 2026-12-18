'use strict';

/* ip_scan.cjs — walk every fixed drive for IPv4 literals and report where each
   one is written. This is the source behind pages/ipmap.html ("ตาราง IP มาตรฐาน").

   Why a scan instead of a hand-kept list: an address that only exists in one
   person's head goes stale silently. Measured 2026-12-11: five addresses were
   still documented as live (192.168.1.10, 192.168.1.30, 192.168.1.37,
   192.168.144.1, 172.18.64.1) and none of them answers ping.

   Guards, because "scan every drive" is how a script hangs for an hour:
     - SKIP_DIRS drops operating-system, package and VCS trees by name on any
       drive (Windows, Program Files, node_modules, .git, .venv ...).
     - Only text extensions (plus extensionless files) are read; a 40 GB VM
       disk or an .iso is never opened.
     - Files above MAX_BYTES are skipped, so a single 2 GB JSON log cannot
       stall the run.
     - A wall-clock budget stops the walk and marks the report partial rather
       than never returning.

   Usage:
     node data/ip_scan.cjs                 # every fixed drive
     node data/ip_scan.cjs C F             # only those roots
     node data/ip_scan.cjs --budget 600    # seconds (default 900)
*/

const fs = require('fs');
const path = require('path');

const OUT = path.join(__dirname, 'ip_inventory.json');

const SKIP_DIRS = new Set([
    // operating system / installed software
    'windows', 'program files', 'program files (x86)', 'programdata',
    'appdata', '$recycle.bin', 'system volume information', 'recovery',
    'perflogs', 'packages', 'microsoft', '$winreagent', 'boot', 'documents and settings',
    // build, package and VCS trees (the two that actually made this slow)
    'node_modules', '.git', '.hg', '.svn', '.venv', 'venv', '__pycache__',
    '.m2', '.gradle', '.npm', '.cargo', '.cache', 'caches', '.next',
    '.nuxt', 'bower_components', '.terraform', '.pytest_cache', '.tox',
    'site-packages', 'dist', 'build', '.output', '.parcel-cache',
    // virtual machine disks and backups (binary by definition)
    '.vmsn', '.vmdk', '.vdi', '.vhdx', '.qcow2'
]);

const TEXT_EXT = new Set([
    '.txt', '.md', '.mdx', '.rst', '.json', '.jsonc', '.js', '.cjs', '.mjs',
    '.ts', '.tsx', '.jsx', '.d.ts', '.vue', '.svelte', '.py', '.pyw', '.ipynb',
    '.ps1', '.psm1', '.bat', '.cmd', '.sh', '.bash', '.zsh', '.ksh', '.fish',
    '.yml', '.yaml', '.toml', '.ini', '.cfg', '.conf', '.config', '.env',
    '.example', '.sample', '.template', '.properties', '.xml', '.svg', '.csv',
    '.tsv', '.sql', '.html', '.htm', '.css', '.scss', '.less', '.lua', '.rb',
    '.go', '.rs', '.java', '.kt', '.cs', '.cpp', '.c', '.h', '.hpp', '.zig',
    '.dockerfile', '.tf', '.tfvars', '.hcl', '.gradle', '.pl', '.php', '.r',
    '.dockerignore', '.gitignore', '.editorconfig', '.lock', '.log', '.map',
    '.pem', '.pub', '.lst', '.dags', '.airflow', '.cfg.example'
]);

const MAX_BYTES = 4 * 1024 * 1024;
const MAX_SAMPLES = 12;

/* IPv4 with real octet bounds — a bare \b\d+\.\d+\.\d+\.\d+\b would also take
   version strings like 1.2.3.456 and date-ish runs. */
const IP_RE = /\b(?:(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)\b/g;

function classify(ip) {
    const p = ip.split('.').map(Number);
    if (p[0] === 127) return 'loopback';
    if (p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168)) return 'private';
    if (p[0] === 169 && p[1] === 254) return 'link-local';
    if (p[0] === 100 && p[1] >= 64 && p[1] <= 127) return 'cgnat/tailscale';
    if (p[0] === 0) return 'unspecified';
    if (p[0] === 172 && p[1] === 0) return 'special';
    return 'public';
}

function listDrives(argv) {
    /* Options take a value: without this, `--budget 900` left "900" in the root
       list and the first walk tried to readdir a folder named 900 (measured:
       0 files, 1 unreadable, 2 ms). Drop each flag AND the token after it. */
    const roots = [];
    for (let i = 0; i < argv.length; i++) {
        const a = argv[i];
        if (a.startsWith('--')) {
            if (a === '--budget') i++;          // skip its value
            continue;
        }
        roots.push(/^[a-z]:$/i.test(a) ? a + '\\' : a);
    }
    // No roots on the command line -> every fixed drive PowerShell can see.
    // This has to run BEFORE the existence filter: returning early from the
    // option branch left the enumeration below unreachable and the scan walked
    // nothing (measured: 0 files, 0 dirs, exit 0 -- a green run that proved
    // nothing, which is worse than a failure).
    if (!roots.length) {
        for (const d of 'CDEFGHIJKLMN') {
            try {
                if (fs.existsSync(d + ':\\')) roots.push(d + ':\\');
            } catch (e) { /* unreadable drive: not listed, so not walked */ }
        }
    }
    // A typo'd root would otherwise be walked as a relative folder and report
    // "0 files" as if the drive were empty.
    return roots.filter(r => {
        const ok = fs.existsSync(r);
        if (!ok) console.error('skip missing root ' + r);
        return ok;
    });
}

function shouldSkipDir(name) {
    return SKIP_DIRS.has(name.toLowerCase());
}

function shouldRead(name) {
    const ext = path.extname(name).toLowerCase();
    if (!ext) return true;                 // Makefile, Dockerfile, LICENSE ...
    return TEXT_EXT.has(ext);
}

function scanFile(file, rel, hits, stats) {
    let text;
    try {
        const st = fs.statSync(file);
        if (st.size > MAX_BYTES) { stats.tooBig++; return; }
        if (!shouldRead(path.basename(file))) { stats.extSkipped++; return; }
        text = fs.readFileSync(file, 'latin1');   // byte-preserving: no decode throw
    } catch (e) { stats.unreadable++; return; }

    IP_RE.lastIndex = 0;
    let m, line = 1, lastIdx = 0, found = 0;
    while ((m = IP_RE.exec(text)) !== null) {
        if (found === 0) {
            // cheap line number: count newlines up to the first hit only
            line = text.slice(0, m.index).split('\n').length;
        } else {
            for (let i = lastIdx; i < m.index; i++) if (text.charCodeAt(i) === 10) line++;
        }
        lastIdx = m.index;
        found++;
        const ip = m[0];
        let rec = hits[ip];
        if (!rec) rec = hits[ip] = { count: 0, class: classify(ip), samples: [] };
        rec.count++;
        if (rec.samples.length < MAX_SAMPLES) rec.samples.push({ file: rel, line });
    }
    if (found) stats.withIp++;
    stats.files++;
}

function walk(root, hits, stats, budget) {
    const stack = [root];
    while (stack.length) {
        if (Date.now() > budget) { stats.timedOut = true; return; }
        const dir = stack.pop();
        let entries;
        try { entries = fs.readdirSync(dir, { withFileTypes: true }); }
        catch (e) { stats.unreadable++; continue; }
        for (const ent of entries) {
            if (Date.now() > budget) { stats.timedOut = true; return; }
            const full = path.join(dir, ent.name);
            if (ent.isDirectory()) {
                if (shouldSkipDir(ent.name)) { stats.dirsSkipped++; continue; }
                // never descend into a directory that is a VM disk image
                if (/\.(vmsn|vmdk|vdi|vhdx|qcow2)$/i.test(ent.name)) { stats.dirsSkipped++; continue; }
                stats.dirs++;
                stack.push(full);
            } else if (ent.isFile()) {
                scanFile(full, full.slice(root.length), hits, stats);
            }
        }
    }
}

function main() {
    const argv = process.argv.slice(2);
    const bi = argv.indexOf('--budget');
    const budgetSec = bi >= 0 ? parseInt(argv[bi + 1], 10) || 900 : 900;
    const drives = listDrives(argv);
    const hits = {};
    const stats = { files: 0, dirs: 0, dirsSkipped: 0, withIp: 0, tooBig: 0,
        extSkipped: 0, unreadable: 0, timedOut: false };
    const perDrive = [];
    const deadline = Date.now() + budgetSec * 1000;

    for (const root of drives) {
        const t0 = Date.now();
        const before = Object.keys(hits).length;
        walk(root, hits, stats, deadline);
        perDrive.push({ root, ms: Date.now() - t0,
            newIps: Object.keys(hits).length - before, timedOut: stats.timedOut });
        console.log('scanned ' + root + ' in ' + perDrive[perDrive.length - 1].ms + 'ms' +
            ' (+' + perDrive[perDrive.length - 1].newIps + ' ips, files=' + stats.files + ')');
        if (stats.timedOut) break;
    }

    const report = {
        at: new Date().toISOString(),
        budgetSec,
        drives: perDrive,
        stats,
        byIp: Object.fromEntries(Object.entries(hits)
            .sort((a, b) => b[1].count - a[1].count))
    };
    fs.writeFileSync(OUT, JSON.stringify(report, null, 1), 'utf8');

    const priv = Object.entries(hits).filter(([, v]) => v.class === 'private' || v.class === 'cgnat/tailscale');
    console.log('\nfiles=' + stats.files + ' dirs=' + stats.dirs +
        ' skippedDirs=' + stats.dirsSkipped + ' unreadable=' + stats.unreadable +
        ' tooBig=' + stats.tooBig + ' extSkipped=' + stats.extSkipped +
        (stats.timedOut ? ' TIMED OUT (partial)' : ''));
    console.log('distinct ips=' + Object.keys(hits).length + ' private/cgnat=' + priv.length);
    console.log('top private: ' + priv.slice(0, 25).map(([ip, v]) => ip + '(' + v.count + ')').join(' '));
    console.log('written ' + OUT);
}

main();

// time: real 2026-12-16T04:04:05.954Z  |  warped 2026-12-16T04:04:30.198Z (+00:00:16.029)  |  5.0x  |  saved 16.029s  |  real 00:00:08.014  |  modelled 00:00:24.043  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
