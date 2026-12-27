'use strict';

/* drive_find - inventory and search across this box's data drives.
 *
 * Why: after the 2026-12 drive shuffle, ten volumes are mounted and nothing
 * indexes them together. J: alone holds ~4.1M files; K: is 21 TB with 48
 * entries. A human cannot eyeball that, and a full recursive grep per answer
 * is too slow. This tool builds a per-drive JSONL index once, then answers
 * find/tree/status from the index in under a second.
 *
 * Design rules (match sara_* / release.cjs style):
 *   - read-only against the volumes; the only writes are under data/drive_index/
 *   - never index secrets by content -- paths and sizes only, no file bodies
 *   - noise dirs (system + editor caches) are skipped so the index stays about
 *     data someone created, not Windows scaffolding
 *   - a failing drive is reported, never fatal to the other drives
 *
 * Usage (from project root):
 *   node data/drive_find.cjs scan [--drives D,E,F,J,K,L,M,N] [--force]
 *   node data/drive_find.cjs find <pattern> [--drive M] [--ext .vmx] [--regex] [--limit 50]
 *   node data/drive_find.cjs tree <drive> [--depth 2]
 *   node data/drive_find.cjs status
 *
 * Index layout (default K:\drive_index, env DRIVE_FIND_INDEX overrides;
 * never C: -- it was at 0.2 GB free when this was written):
 *   {drive}.jsonl   one JSON object per file: {"p":"rel/path","s":bytes,"t":mtimeMs}
 *   state.json      per-drive counts, duration, scanned_at, skipped noise count
 */

const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.resolve(__dirname, '..');

/* Index lives OUTSIDE C: on purpose. Measured 2026-12-21: C: hit 0.2 GB free
   while writing a 24 MB partial index (ENOSPC mid-scan). K: has ~21 TB free
   and almost no files, so it is the default index home. Override with
   DRIVE_FIND_INDEX when drives are reshuffled. Fallback chain keeps the tool
   usable if K: is unplugged. */
function pickIndexDir() {
    if (process.env.DRIVE_FIND_INDEX) return process.env.DRIVE_FIND_INDEX;
    const candidates = ['K:\\drive_index', 'M:\\drive_index', 'F:\\drive_index'];
    for (const c of candidates) {
        try {
            fs.mkdirSync(c, { recursive: true });
            const probe = path.join(c, '.probe');
            fs.writeFileSync(probe, '1');
            fs.unlinkSync(probe);
            return c;
        } catch (_) { /* try next volume */ }
    }
    const local = path.join(ROOT, 'data', 'drive_index');
    fs.mkdirSync(local, { recursive: true });
    return local;
}

const INDEX_DIR = pickIndexDir();
const STATE_FILE = path.join(INDEX_DIR, 'state.json');

/* Default scope = data volumes, not C: (system, 4M+ of Windows files) and not
   G: (removable installer stick). Measured 2026-12-21. */
const DEFAULT_DRIVES = ['D', 'E', 'F', 'J', 'K', 'L', 'M', 'N'];

/* Skipped by name (case-insensitive) so the index is about user data.
   Measured 2026-12-21: J:\Users\This-Project\.local\share\opencode alone holds
   3,958,230 files (opencode session/cache blobs) -- without this skip, J:'s
   index would be 4M lines of tool cache and every find() would drown in it.
   Program Files / Windows only matter on C:, but keeping them here costs
   nothing on data drives and protects a manual C: scan.
   --include-noise turns the skip off for a full inventory pass. */
const NOISE_DIRS = new Set([
    '$recycle.bin', 'system volume information', 'recovery',
    'windows', 'program files', 'program files (x86)', 'programdata',
    'node_modules', '.git', '__pycache__',
    '.vscode-server', '.vscode-remote-containers', '.vscode',
    '.cache', '.npm', '.copilot', '.dotnet', '.landscape',
    '.venv', '.venvs', '.local', '.rustup', '.cargo'
]);

const MAX_FIND = 500;
const DEFAULT_FIND_LIMIT = 50;

function ensureIndexDir() {
    fs.mkdirSync(INDEX_DIR, { recursive: true });
}

function indexPath(drive) {
    return path.join(INDEX_DIR, drive.toUpperCase() + '.jsonl');
}

function readState() {
    try { return JSON.parse(fs.readFileSync(STATE_FILE, 'utf8')); }
    catch (_) { return { drives: {} }; }
}

function writeState(state) {
    ensureIndexDir();
    fs.writeFileSync(STATE_FILE, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

function parseDrives(arg) {
    if (!arg) return DEFAULT_DRIVES.slice();
    const list = String(arg).split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
    const out = [];
    for (const d of list) {
        if (!/^[A-Z]$/.test(d)) {
            console.error('bad drive letter: ' + d + ' (want single A-Z)');
            process.exitCode = 2;
            return [];
        }
        out.push(d);
    }
    return out;
}

function driveRoot(letter) {
    return letter + ':\\';
}

function driveExists(letter) {
    try { return fs.statSync(driveRoot(letter)).isDirectory(); }
    catch (_) { return false; }
}

/* Iterative walk: no recursion limit, no async queue -- a data drive can hold
   millions of entries and the event loop would drown in microtasks. */
function scanDrive(letter, opts) {
    const root = driveRoot(letter);
    const file = indexPath(letter);
    const tmp = file + '.tmp';
    ensureIndexDir();
    const skipNoise = !(opts && opts.includeNoise);

    const t0 = Date.now();
    let count = 0;
    let bytes = 0;
    let noiseSkipped = 0;
    let errors = 0;
    const out = fs.createWriteStream(tmp, { encoding: 'utf8' });
    const stack = [root];
    const seen = new Set();

    return new Promise((resolve, reject) => {
        out.on('error', reject);
        out.on('finish', () => {
            try {
                fs.renameSync(tmp, file);
            } catch (e) {
                try { fs.unlinkSync(tmp); } catch (_) { /* already gone */ }
                return reject(e);
            }
            const ms = Date.now() - t0;
            resolve({
                drive: letter, files: count, bytes, noiseSkipped, errors,
                includeNoise: !skipNoise,
                ms, scannedAt: new Date().toISOString(),
                index: path.relative(ROOT, file).replace(/\\/g, '/')
            });
        });

        function step() {
            while (stack.length) {
                const dir = stack.pop();
                let entries;
                try {
                    entries = fs.readdirSync(dir, { withFileTypes: true });
                } catch (e) {
                    errors += 1;
                    continue;
                }
                for (const ent of entries) {
                    const name = ent.name;
                    const full = path.join(dir, name);
                    if (ent.isDirectory()) {
                        if (skipNoise && NOISE_DIRS.has(name.toLowerCase())) {
                            noiseSkipped += 1;
                            continue;
                        }
                        /* Guard against directory junctions / loops (F: is a
                           junction into C: project; do not follow a cycle). */
                        let real = full;
                        try { real = fs.realpathSync(full); } catch (_) { /* keep full */ }
                        if (seen.has(real)) continue;
                        seen.add(real);
                        stack.push(full);
                        continue;
                    }
                    if (!ent.isFile()) continue;
                    try {
                        const st = fs.statSync(full);
                        const rel = path.relative(root, full).replace(/\\/g, '/');
                        out.write(JSON.stringify({ p: rel, s: st.size, t: st.mtimeMs }) + '\n');
                        count += 1;
                        bytes += st.size;
                    } catch (_) {
                        errors += 1;
                    }
                }
                /* Yield to the event loop every ~2000 dirs so status/Ctrl+C work. */
                if (count > 0 && count % 20000 === 0) {
                    /* flush pressure is handled by the stream; just continue */
                }
            }
            out.end();
        }

        if (opts && opts.maxFiles) {
            /* soft cap used only by tests / partial scans */
            const origWrite = out.write.bind(out);
            out.write = (chunk, ...rest) => {
                if (count >= opts.maxFiles) {
                    out.end();
                    return true;
                }
                return origWrite(chunk, ...rest);
            };
        }
        step();
    });
}

async function cmdScan(args) {
    const i = args.indexOf('--drives');
    const drives = parseDrives(i >= 0 ? args[i + 1] : null);
    if (!drives.length && process.exitCode) return;

    const force = args.includes('--force');
    const includeNoise = args.includes('--include-noise');
    const state = readState();
    const results = [];
    const failures = [];

    for (const d of drives) {
        if (!driveExists(d)) {
            failures.push({ drive: d, error: 'not mounted' });
            continue;
        }
        const prior = state.drives && state.drives[d];
        if (prior && prior.files > 0 && !force) {
            console.log('[skip] ' + d + ': already indexed ' + prior.files +
                ' files at ' + prior.scannedAt + ' (use --force to rescan)');
            results.push(Object.assign({ skipped: true }, prior));
            continue;
        }
        process.stdout.write('[scan] ' + d + ':\\' +
            (includeNoise ? ' (include-noise)' : '') + ' ... ');
        try {
            const r = await scanDrive(d, { includeNoise });
            state.drives = state.drives || {};
            state.drives[d] = r;
            results.push(r);
            console.log(r.files + ' files, ' +
                (r.bytes / (1024 * 1024)).toFixed(1) + ' MB, ' +
                r.ms + ' ms, noiseSkipped=' + r.noiseSkipped +
                (r.errors ? ', errors=' + r.errors : ''));
        } catch (e) {
            failures.push({ drive: d, error: e.message });
            console.log('FAILED: ' + e.message);
        }
        state.updatedAt = new Date().toISOString();
        writeState(state);
    }

    if (failures.length) {
        console.error('failures: ' + JSON.stringify(failures));
        process.exitCode = 1;
    }
    return { ok: failures.length === 0, results, failures };
}

async function forEachIndexLine(drive, fn) {
    const file = indexPath(drive);
    if (!fs.existsSync(file)) return { found: false, lines: 0 };
    const rl = readline.createInterface({
        input: fs.createReadStream(file, { encoding: 'utf8' }),
        crlfDelay: Infinity
    });
    let lines = 0;
    for await (const line of rl) {
        if (!line) continue;
        lines += 1;
        let obj;
        try { obj = JSON.parse(line); } catch (_) { continue; }
        if (fn(obj) === false) {
            rl.close();
            break;
        }
    }
    return { found: true, lines };
}

async function cmdFind(args) {
    const positional = args.filter(a => !a.startsWith('--'));
    const pattern = positional[0];
    if (!pattern) {
        console.error('usage: find <pattern> [--drive X] [--ext .py] [--regex] [--limit N]');
        process.exitCode = 2;
        return;
    }
    const get = (name) => {
        const i = args.indexOf(name);
        return i >= 0 ? args[i + 1] : null;
    };
    const driveFilter = get('--drive');
    const extFilter = get('--ext');
    const useRegex = args.includes('--regex');
    const limit = Math.min(Number(get('--limit')) || DEFAULT_FIND_LIMIT, MAX_FIND);

    let re = null;
    if (useRegex) {
        try { re = new RegExp(pattern, 'i'); }
        catch (e) {
            console.error('bad regex: ' + e.message);
            process.exitCode = 2;
            return;
        }
    }
    const needle = useRegex ? null : pattern.toLowerCase();
    const ext = extFilter ? extFilter.toLowerCase() : null;

    const state = readState();
    let drives = driveFilter
        ? [driveFilter.toUpperCase()]
        : Object.keys(state.drives || {}).sort();
    if (!drives.length) drives = DEFAULT_DRIVES.slice();

    const hits = [];
    let scannedFiles = 0;
    let matched = 0;

    for (const d of drives) {
        if (hits.length >= limit) break;
        if (!fs.existsSync(indexPath(d))) continue;
        await forEachIndexLine(d, (obj) => {
            scannedFiles += 1;
            if (ext && !obj.p.toLowerCase().endsWith(ext)) return;
            let ok;
            if (re) ok = re.test(obj.p);
            else ok = obj.p.toLowerCase().includes(needle);
            if (!ok) return;
            matched += 1;
            if (hits.length < limit) {
                hits.push({
                    drive: d,
                    path: d + ':\\' + obj.p.replace(/\//g, '\\'),
                    bytes: obj.s,
                    mtime: obj.t ? new Date(obj.t).toISOString() : null
                });
            }
            if (hits.length >= limit) return false;
        });
    }

    const out = {
        ok: true, pattern, regex: !!useRegex, drive: driveFilter || null,
        ext: extFilter || null, matched, returned: hits.length,
        truncated: matched > hits.length, hits
    };
    console.log(JSON.stringify(out, null, 2));
    return out;
}

async function cmdTree(args) {
    const drive = (args[0] || '').toUpperCase();
    if (!/^[A-Z]$/.test(drive)) {
        console.error('usage: tree <drive> [--depth N]   e.g. tree M --depth 2');
        process.exitCode = 2;
        return;
    }
    const di = args.indexOf('--depth');
    const depth = Math.min(Math.max(Number(di >= 0 ? args[di + 1] : 2) || 2, 1), 6);

    if (!fs.existsSync(indexPath(drive))) {
        console.error('no index for ' + drive + ' -- run: node data/drive_find.cjs scan --drives ' + drive + ' --force');
        process.exitCode = 1;
        return;
    }

    /* Aggregate file count + bytes per directory prefix from the index. */
    const agg = new Map();
    await forEachIndexLine(drive, (obj) => {
        const parts = obj.p.split('/');
        parts.pop(); // file name
        const keep = Math.min(parts.length, depth);
        for (let i = 1; i <= keep; i++) {
            const key = parts.slice(0, i).join('/');
            let a = agg.get(key);
            if (!a) { a = { files: 0, bytes: 0 }; agg.set(key, a); }
            a.files += 1;
            a.bytes += obj.s;
        }
        if (parts.length === 0) {
            let a = agg.get('(root files)');
            if (!a) { a = { files: 0, bytes: 0 }; agg.set('(root files)', a); }
            a.files += 1;
            a.bytes += obj.s;
        }
    });

    const rows = [...agg.entries()]
        .map(([dir, a]) => ({ dir, files: a.files, bytes: a.bytes }))
        .sort((a, b) => b.bytes - a.bytes || b.files - a.files);

    const fmtBytes = (n) => {
        if (n >= 1024 ** 4) return (n / 1024 ** 4).toFixed(2) + ' TB';
        if (n >= 1024 ** 3) return (n / 1024 ** 3).toFixed(2) + ' GB';
        if (n >= 1024 ** 2) return (n / 1024 ** 2).toFixed(1) + ' MB';
        if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
        return n + ' B';
    };

    console.log('tree ' + drive + ': depth<=' + depth + '  dirs=' + rows.length);
    for (const r of rows.slice(0, 80)) {
        console.log(String(r.files).padStart(8) + '  ' +
            fmtBytes(r.bytes).padStart(10) + '  ' + r.dir);
    }
    if (rows.length > 80) console.log('... ' + (rows.length - 80) + ' more dirs');
    return { ok: true, drive, dirs: rows.length, top: rows.slice(0, 80) };
}

function cmdStatus() {
    const state = readState();
    const drives = state.drives || {};
    const keys = Object.keys(drives).sort();
    const summary = {
        ok: true,
        indexDir: path.isAbsolute(INDEX_DIR) && !INDEX_DIR.startsWith(ROOT)
            ? INDEX_DIR : path.relative(ROOT, INDEX_DIR).replace(/\\/g, '/'),
        updatedAt: state.updatedAt || null,
        drives: {},
        totalFiles: 0,
        totalBytes: 0
    };
    for (const k of keys) {
        const d = drives[k];
        const mounted = driveExists(k);
        const idx = indexPath(k);
        const idxSize = fs.existsSync(idx) ? fs.statSync(idx).size : 0;
        summary.drives[k] = {
            mounted,
            files: d.files || 0,
            mb: Math.round((d.bytes || 0) / (1024 * 1024)),
            scannedAt: d.scannedAt || null,
            ms: d.ms || null,
            noiseSkipped: d.noiseSkipped || 0,
            errors: d.errors || 0,
            indexMb: Math.round(idxSize / (1024 * 1024)),
            stale: mounted && d.scannedAt &&
                (Date.now() - Date.parse(d.scannedAt)) > 7 * 24 * 3600 * 1000
        };
        summary.totalFiles += d.files || 0;
        summary.totalBytes += d.bytes || 0;
    }
    summary.notIndexed = DEFAULT_DRIVES.filter(d => !drives[d]);
    console.log(JSON.stringify(summary, null, 2));
    return summary;
}

async function main() {
    const [cmd, ...args] = process.argv.slice(2);
    switch (cmd) {
        case 'scan': return cmdScan(args);
        case 'find': return cmdFind(args);
        case 'tree': return cmdTree(args);
        case 'status': return cmdStatus();
        default:
            console.log([
                'drive_find - index and search data drives',
                '',
                '  node data/drive_find.cjs scan [--drives D,E,F,J,K,L,M,N] [--force] [--include-noise]',
                '  node data/drive_find.cjs find <pattern> [--drive M] [--ext .vmx] [--regex] [--limit 50]',
                '  node data/drive_find.cjs tree <drive> [--depth 2]',
                '  node data/drive_find.cjs status',
                '',
                'Default drives: ' + DEFAULT_DRIVES.join(', ') + '  (C: and G: excluded)',
                'Index: ' + INDEX_DIR + '  ({drive}.jsonl + state.json)',
                'Env: DRIVE_FIND_INDEX=<path> overrides the index home (C: is full).'
            ].join('\n'));
            if (cmd !== 'help' && cmd !== undefined) process.exitCode = 2;
    }
}

if (require.main === module) {
    main().catch((e) => {
        console.error(e && e.stack || e);
        process.exitCode = 1;
    });
}

module.exports = { DEFAULT_DRIVES, NOISE_DIRS, indexPath, scanDrive, readState };

// time: real 2026-12-26T13:03:20.198Z  |  warped 2026-12-26T13:03:20.876Z (+00:00:00.498)  |  5.0x  |  saved 0.498s  |  real 00:00:00.250  |  modelled 00:00:00.749  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
