'use strict';

/* Every memory store on this box, measured -- not remembered.
   Drive letters drift here: the old Windows install moved things around
   (F: -> K: -> M: has all been a home for duo_memory at some point), so no
   path in this file is trusted. The scan enumerates the fixed drives that
   answer right now and reports what is actually on them.

   What it returns per store: how many files, how many bytes, when it was
   last written, and a standard classification so a backup copy is never
   mistaken for the live one. */

const fs = require('fs');
const path = require('path');
const os = require('os');

/* Names that mean "this directory holds memory". Lowercase compare. */
const STORE_NAMES = new Set([
    'memory', 'mem', 'memo', 'duo_memory', 'whatisthis-memory', 'brain',
    'knowledge', 'sara_memory', 'infinity_memory', 'memory_backup',
    'ledger', 'memories'
]);

/* Never descend into these while looking for stores. */
const SKIP_DIRS = new Set([
    '$recycle.bin', 'windows', 'program files', 'program files (x86)',
    'programdata', 'node_modules', '.git', '.vscode', '.cache', 'appdata',
    'system volume information', 'recovery', '$winreagent', 'documents and settings'
]);

/* Patterns that mark a copy as NOT the live store. */
const COPY_RE = /(?:^|[\\/])(?:backup|backups|_stale|stale|testextract|thisgood-test|originals|usb|archive|old)(?:[\\/-]|$)/i;

const MAX_DEPTH = 3;          // discovery depth from each drive root
const MAX_FILES = 400000;     // per-store file cap; a bigger one is reported as capped
const CACHE_MS = 5 * 60 * 1000;

let cache = null;             // { at, payload }
let inflight = null;          // shared promise so N callers scan once

function fixedDrives() {
    const out = [];
    for (let code = 65; code <= 90; code++) {
        const letter = String.fromCharCode(code);
        const root = letter + ':\\';
        try {
            if (fs.existsSync(root)) out.push(root);
        } catch (_) { /* unreadable letter: skip, never throw the scan */ }
    }
    return out;
}

function driveInfo(root) {
    try {
        const s = fs.statfsSync(root);
        const total = s.blocks * s.bsize;
        const free = s.bavail * s.bsize;
        return {
            root,
            total_bytes: total,
            free_bytes: free,
            used_bytes: total - free,
            used_pct: total ? Math.round(((total - free) / total) * 100) : null
        };
    } catch (_) {
        return { root, total_bytes: null, free_bytes: null, used_bytes: null, used_pct: null };
    }
}

/* Breadth-first discovery: find candidate store dirs without walking into
   system trees. Returns absolute paths, parents before children. One level
   at a time, the level in parallel -- 11 drives cost ~0.5 s this way. */
async function discover(root) {
    const found = [];
    let frontier = [{ dir: root, depth: 0 }];
    while (frontier.length) {
        const batch = frontier.splice(0, 64);
        const perDir = await Promise.all(batch.map(async ({ dir, depth }) => {
            let entries;
            try {
                entries = await fsp.readdir(dir, { withFileTypes: true });
            } catch (_) {
                return []; // access denied or vanished mid-scan
            }
            const next = [];
            for (const e of entries) {
                if (!e.isDirectory() && !e.isSymbolicLink()) continue;
                const name = e.name;
                if (name.startsWith('$') || name.startsWith('.')) continue;
                if (SKIP_DIRS.has(name.toLowerCase())) continue;
                const full = path.join(dir, name);
                if (STORE_NAMES.has(name.toLowerCase())) found.push(full);
                if (depth + 1 <= MAX_DEPTH) next.push({ dir: full, depth: depth + 1 });
            }
            return next;
        }));
        for (const arr of perDir) frontier.push(...arr);
    }
    return found;
}

/* Real numbers for one store: files, bytes, newest write.
   Serial statSync on 187k files measured 112 s; the same work in parallel
   batches is a few seconds, so this is async and bounded. */
async function measure(dir) {
    let files = 0;
    let bytes = 0;
    let newest = 0;
    let capped = false;
    const stack = [dir];
    const pending = [];

    const statOne = async (full) => {
        try {
            const st = await fsp.stat(full);
            files++;
            bytes += st.size;
            if (st.mtimeMs > newest) newest = st.mtimeMs;
        } catch (_) { /* vanished between readdir and stat */ }
    };

    while (stack.length && !capped) {
        const cur = stack.pop();
        let entries;
        try {
            entries = await fsp.readdir(cur, { withFileTypes: true });
        } catch (_) {
            continue;
        }
        for (const e of entries) {
            const full = path.join(cur, e.name);
            if (e.isDirectory() && !e.isSymbolicLink()) {
                if (SKIP_DIRS.has(e.name.toLowerCase())) continue;
                stack.push(full);
                continue;
            }
            if (!e.isFile()) continue;
            pending.push(statOne(full));
            if (pending.length >= 512) {
                await Promise.all(pending.splice(0));
                if (files >= MAX_FILES) { capped = true; break; }
            }
        }
        if (files >= MAX_FILES) { capped = true; break; }
    }
    await Promise.all(pending);
    return { files, bytes, newest_ms: newest || null, capped };
}

function ownerOf(p) {
    const low = p.toLowerCase();
    if (low.includes('duo_memory') || /[\\/]duo[\\/]/.test(low) || low.includes('.duo')) return 'duo';
    if (low.includes('sara')) return 'sara';
    if (low.includes('whatisthis') || low.includes('whatis')) return 'whatisthis';
    if (low.includes('thisgood')) return 'thisgood';
    if (low.includes('infinity_memory') || low.includes('airflow_migration')) return 'airflow';
    if (low.includes('whoisthis')) return 'whoisthis';
    if (low.includes('brain')) return 'brain';
    if (low.includes('knowledge')) return 'knowledge';
    if (low.includes('mimo')) return 'mimo';
    return 'unknown';
}

function classify(entry, nowMs) {
    if (entry.files === 0) return 'empty';
    if (COPY_RE.test(entry.path)) return 'copy';
    const ageDays = entry.newest_ms ? (nowMs - entry.newest_ms) / 86400000 : Infinity;
    if (ageDays <= 7) return 'live';
    if (ageDays <= 30) return 'warm';
    return 'cold';
}

async function scan() {
    const started = Date.now();
    const nowMs = started;
    const drives = fixedDrives().map(driveInfo);

    /* Discover every drive first (cheap, ~0.5 s), then measure all the
       stores at once -- they do not depend on each other. */
    const discovered = [];
    const perDrive = await Promise.all(drives.map(async d => discover(d.root)));
    for (const arr of perDrive) discovered.push(...arr);

    const seen = new Set();
    const todo = [];
    for (const dir of discovered) {
        const norm = path.resolve(dir).toLowerCase();
        if (seen.has(norm)) continue;
        seen.add(norm);
        todo.push(path.resolve(dir));
    }

    const measured = await Promise.all(todo.map(async p => {
        const m = await measure(p);
        return {
            path: p,
            drive: p.slice(0, 2).toUpperCase(),
            owner: ownerOf(p),
            files: m.files,
            bytes: m.bytes,
            newest_ms: m.newest_ms,
            capped: m.capped
        };
    }));

    const stores = measured;

    /* A store nested inside another store is counted, but flagged, so the
       page can show the parent once instead of double-reporting its size. */
    const parents = new Set(stores.map(s => s.path.toLowerCase()));
    for (const s of stores) {
        const low = s.path.toLowerCase();
        s.nested = [...parents].some(p => p !== low && low.startsWith(p + path.sep));
        s.state = classify(s, nowMs);
        s.size_display = human(s.bytes);
        s.newest = s.newest_ms ? new Date(s.newest_ms).toISOString() : null;
    }
    stores.sort((a, b) => (b.nested - a.nested) || (b.bytes - a.bytes));

    const totals = stores.reduce((acc, s) => {
        if (s.nested) return acc;
        acc.stores += 1;
        acc.files += s.files;
        acc.bytes += s.bytes;
        if (s.state === 'live') acc.live += 1;
        if (s.state === 'copy') acc.copies += 1;
        if (s.state === 'empty') acc.empty += 1;
        return acc;
    }, { stores: 0, files: 0, bytes: 0, live: 0, copies: 0, empty: 0 });

    const byOwner = {};
    for (const s of stores) {
        if (s.nested) continue;
        const o = byOwner[s.owner] || (byOwner[s.owner] = { stores: 0, bytes: 0, files: 0 });
        o.stores++; o.bytes += s.bytes; o.files += s.files;
    }
    for (const k of Object.keys(byOwner)) byOwner[k].size_display = human(byOwner[k].bytes);

    const total = os.totalmem();
    const free = os.freemem();

    return {
        ok: true,
        scanned_at: new Date(started).toISOString(),
        elapsed_ms: Date.now() - started,
        ram: {
            total_bytes: total,
            free_bytes: free,
            used_bytes: total - free,
            used_pct: total ? Math.round(((total - free) / total) * 100) : null,
            total_display: human(total),
            free_display: human(free),
            cpus: (os.cpus() || []).length,
            loadavg: os.loadavg().map(n => Math.round(n * 100) / 100),
            host: os.hostname(),
            platform: os.platform(),
            release: os.release()
        },
        totals: Object.assign({ size_display: human(totals.bytes) }, totals),
        drives,
        by_owner: byOwner,
        stores,
        note: 'measured live from disk; drive letters are discovered, never assumed'
    };
}

function human(bytes) {
    if (bytes == null) return '—';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    let n = Number(bytes) || 0;
    let i = 0;
    while (n >= 1024 && i < units.length - 1) { n /= 1024; i++; }
    return (i === 0 ? String(Math.round(n)) : n.toFixed(n >= 100 ? 0 : n >= 10 ? 1 : 2)) + ' ' + units[i];
}

/* The walk touches every drive, so it must never run inside a request.
   Three layers, cheapest first:
     1. RAM copy from this process (5 min)
     2. the JSON snapshot on disk, so a portal restart still answers at once
     3. a background rescan -- kicked, never awaited, and reported as such.
   `force` skips 1 and 2 and rescan. A caller that gets `scanning:true`
   should poll; the numbers it does get are the last real measurement. */
const CACHE_FILE = path.resolve(__dirname, '..', 'infinity_memory', 'memory_storage_cache.json');
const STALE_MS = 60 * 60 * 1000; // a snapshot older than this is marked stale

function loadDisk() {
    try {
        const raw = JSON.parse(fs.readFileSync(CACHE_FILE, 'utf8'));
        if (raw && raw.ok && Array.isArray(raw.stores)) return raw;
    } catch (_) { /* no snapshot yet */ }
    return null;
}

function saveDisk(payload) {
    try {
        fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
        const tmp = CACHE_FILE + '.tmp-' + process.pid;
        fs.writeFileSync(tmp, JSON.stringify(payload));
        fs.renameSync(tmp, CACHE_FILE);
    } catch (_) { /* a read-only drive must not break the endpoint */ }
}

function stamp(payload, cached, scannedAtMs) {
    const age = Date.now() - scannedAtMs;
    return Object.assign({}, payload, {
        cached,
        age_ms: age,
        age_display: age < 60000 ? Math.round(age / 1000) + 's'
            : age < 3600000 ? Math.round(age / 60000) + 'm'
            : (age / 3600000).toFixed(1) + 'h',
        stale: age > STALE_MS,
        scanning: false
    });
}

function kickRescan() {
    if (inflight) return inflight;
    inflight = (async () => {
        try {
            const payload = await scan();
            cache = { at: Date.now(), payload };
            saveDisk(payload);
            return payload;
        } catch (e) {
            return { ok: false, error: e.message };
        } finally {
            inflight = null;
        }
    })();
    return inflight;
}

async function getStorage(force) {
    if (!force && cache && (Date.now() - cache.at) < CACHE_MS) {
        return stamp(cache.payload, true, cache.at);
    }
    if (!force) {
        const disk = loadDisk();
        if (disk) {
            const at = Date.parse(disk.scanned_at) || 0;
            if ((Date.now() - at) < STALE_MS) {
                cache = { at, payload: disk };   // warm the RAM copy
                if (!inflight) kickRescan();      // refresh behind the response
                return stamp(disk, true, at);
            }
        }
    }
    if (inflight) {
        await inflight; // a rescan is already running; give the caller its result
        if (cache) return stamp(cache.payload, true, cache.at);
    }
    const payload = await kickRescan();
    return stamp(payload, false, Date.parse(payload.scanned_at) || Date.now());
}

module.exports = { getStorage, human, scan, CACHE_FILE };
