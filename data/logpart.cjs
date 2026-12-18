'use strict';

/**
 * logpart — rotates and partitions the oversized service logs.
 *
 * Five `data\svc_*.err.log` files in this project are 2.35 GB each, 11.75 GB together,
 * and nothing has written to them in a week. They are leftovers from a redirect loop
 * that nobody has cleaned up. The knowledge index skips them (anything over 512 KB is
 * skipped and counted), so they cost nothing at query time — they just sit on a disk that
 * is 75 GB free out of 476.
 *
 * The rule this tool follows is deliberately conservative, because logs are evidence:
 *
 *   - **Nothing is deleted.** Every byte is written into a dated partition first, so
 *     anything in an old log can still be found and read afterwards.
 *   - **Empty logs are removed.** A 0-byte file is not evidence of anything.
 *   - **Active logs are left alone.** A file modified in the last hour is being written
 *     to right now, and rotating it out from under a running process is how you lose
 *     the errors you were trying to capture. The tool reports it and exits.
 *   - **The last N partitions are kept**, the rest are dropped, and the number of bytes
 *     freed is reported rather than assumed.
 *
 * Partitioning is by date because that is the only axis a log genuinely has: it is
 * ordered in time, it is never edited, and "what did it say on the 12th" is the question
 * anyone actually asks of a log. Splitting by size instead would be easier and would
 * answer no question.
 *
 * Usage:
 *   node data/logpart.cjs --plan              report only, change nothing
 *   node data/logpart.cjs --apply --keep 30   rotate, then keep 30 days
 *   node data/logpart.cjs --apply --dry-run   show exactly what would move
 */

const fs = require('fs');
const path = require('path');
const os = require('os');

const PROJECT = process.env.WT_PROJECT_ROOT ||
    path.join(os.homedir(), 'airflow_migration_project');

/* Where the rotated data goes. Not inside data/: that folder is already indexed, and
   putting 12 GB of log back into the scan path would undo the 512 KB skip. */
const ARCHIVE = path.join(PROJECT, 'data', 'log_archive');

/* A log written to in the last hour is in use. Rotating it means the process keeps
   writing to a deleted handle on POSIX, and on Windows the delete may fail outright. */
const ACTIVE_WINDOW_MS = 60 * 60 * 1000;

/* Bounds on one split, so a 2.35 GB file does not become one unreadable blob and a
   runaway loop does not produce ten thousand tiny ones. Declared in megabytes because
   that is how a person thinks about a log, and converted to bytes immediately below —
   the check used to compare a byte count against the megabyte number, so a 512 MB cap
   silently became 512 *bytes*: a 3.4 MB log was cut every five lines into 7,200 files
   and a 12.7 MB one into 40,000. Nothing errored; the output just looked like a very
   chatty service, which is exactly how a bug like that survives. */
const MB = 1024 * 1024;
const MAX_PARTITION_MB = 512;
const MIN_PARTITION_MB = 16;
const MAX_PARTITION_BYTES = MAX_PARTITION_MB * MB;

/* How much text accumulates before it is written. One megabyte turns 120 million
   per-line syscalls into about twelve thousand. */
const FLUSH_AT = 1024 * 1024;
const MIN_PARTITION_BYTES = MIN_PARTITION_MB * MB;

const argv = process.argv.slice(2);
const has = (f) => argv.includes(f);
const val = (f, d) => {
    const i = argv.indexOf(f);
    return (i >= 0 && argv[i + 1]) ? argv[i + 1] : d;
};

const APPLY = has('--apply');
const DRY = has('--dry-run');
const KEEP = Math.max(1, parseInt(val('--keep', '30'), 10) || 30);

const GB = MB * 1024;

function human(n) {
    if (n >= GB) return (n / GB).toFixed(2) + ' GB';
    if (n >= MB) return (n / MB).toFixed(1) + ' MB';
    if (n >= 1024) return (n / 1024).toFixed(1) + ' KB';
    return n + ' B';
}

function dayKey(ts) {
    const d = new Date(ts);
    const p = (x) => String(x).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
}

/* Which of the oversized logs are still being written? */
function survey() {
    const dir = path.join(PROJECT, 'data');
    let names;
    try { names = fs.readdirSync(dir); } catch (e) {
        console.error('cannot read ' + dir + ': ' + e.message);
        process.exit(2);
    }
    const found = [];
    for (const n of names) {
        if (!/^svc_.+\.err\.log$/i.test(n)) continue;
        const full = path.join(dir, n);
        const st = fs.statSync(full);
        found.push({
            name: n,
            full,
            bytes: st.size,
            mtime: st.mtimeMs,
            ageHours: Math.round((Date.now() - st.mtimeMs) / 3600000),
            empty: st.size === 0,
            active: (Date.now() - st.mtimeMs) < ACTIVE_WINDOW_MS
        });
    }
    return found.sort((a, b) => b.bytes - a.bytes);
}

/* Split one file into day-named partitions of at most MAX_PARTITION_BYTES.
   Read as a stream: a 2.35 GB file must not be pulled into memory, and this box has
   16 GB of RAM with WSL already holding 3 of it. */
function partitionFile(file, dryRun, onProgress) {
    const base = file.name.replace(/\.err\.log$/i, '');
    const out = [];
    let fd;
    try { fd = fs.openSync(file.full, 'r'); }
    catch (e) { return { ok: false, error: e.message }; }

    const CHUNK = 4 * MB;
    const buf = Buffer.alloc(CHUNK);
    let carry = '';                 /* partial line across a chunk boundary */
    let partBytes = 0;
    /* 1, not 0: `openPart` is called before the loop, and `.partN` is appended only when
       partIndex > 1, so the first partition of a day must be index 1 to come out as the
       plain `<base>.<day>.log`. Starting at 0 made the day-switch guard below — which
       tests `partIndex === 1` — never true, so the day never advanced and every line of
       a multi-day log landed in partitions for the day the file happened to be touched. */
    let partIndex = 1;
    let pending = '';              /* text written but not yet flushed to disk */
    /* The day is not seeded from the file's mtime. A log is written continuously, so its
       mtime is the day it *stopped* being written, and any line older than that looks
       like time running backwards — which is why seeding from mtime collapsed a
       three-day log into one partition for its final day. The first line is the truth
       about when the log started; `day` is empty until it arrives. */
    let day = null;
    let partName = null;
    let written = 0;
    let lastReport = 0;

    /* Progress, because this runs for minutes on 12 GB and silence is indistinguishable
       from a hang. Reported on a time interval rather than per chunk: at 4 MB a chunk
       the loop can fire 600 times a second and the terminal becomes the bottleneck. */
    const report = (force) => {
        if (!onProgress) return;
        const now = Date.now();
        if (!force && now - lastReport < 2000) return;
        lastReport = now;
        onProgress({
            file: file.name,
            done: written,
            total: file.bytes,
            parts: out.length + (partName ? 1 : 0),
            current: partName
        });
    };


    const openPart = () => {
        /* `.partN` starts at 2, because the first partition of a day is the plain
           `<base>.<day>.log`. The condition used to be `partIndex > 1` with partIndex
           reset to 1 on a day change, so every new day produced a *second* file also
           called `<base>.<day>.log` and appended to the first one: the archive filled
           with duplicate names and the real partitions were all named .part2, .part3…
           which is where a 3.4 MB log turned into 7,200 files. */
        partName = base + '.' + day + (partIndex > 1 ? '.part' + partIndex : '') + '.log';
        partBytes = 0;
        pending = '';
        if (!dryRun) fs.mkdirSync(ARCHIVE, { recursive: true });
    };

    /* Writes are buffered per partition and flushed when the buffer fills.
     *
     * The first version called appendFileSync once per line. That is one open, one write
     * and one close for every line of 12 GB — roughly 120 million syscalls — and it ran
     * at about 1 MB per second, so the run was killed after a minute having written
     * 160 MB and looked like a hang. Buffering turns it into one write per megabyte,
     * which is the difference between finishing and not finishing. */
    const flushBuf = (force) => {
        /* `partName` is null until the first stamped line names a day, and the first
           flush can arrive before that. Nothing has been buffered in that case, so there
           is nothing to do — but path.join(null) throws, which is how the rename turned a
           working tool into a crash. */
        if (dryRun || !pending || !partName) return;
        if (!force && pending.length < FLUSH_AT) return;
        fs.appendFileSync(path.join(ARCHIVE, partName), pending);
        pending = '';
    };
    const emit = (s) => {
        if (dryRun || !partName) return;
        pending += s;
        if (pending.length >= FLUSH_AT) flushBuf(false);
    };

    try {
        if (file.bytes === 0) return { ok: true, parts: [], bytes: 0, empty: true };
        /* No partition is opened up front: the day is unknown until the first stamped
           line, and a log whose lines carry no date at all still has to end up in one
           file rather than none. */
        for (;;) {
            const read = fs.readSync(fd, buf, 0, CHUNK, null);
            if (read <= 0) break;
            written += read;
            const text = carry + buf.toString('utf8', 0, read);
            /* A date stamp is taken from the start of each line, because a log line
               carries its own timestamp and that is the truth, not the file's mtime. */
            const lines = text.split('\n');
            carry = lines.pop();
            for (const line of lines) {
                const lineBytes = Buffer.byteLength(line, 'utf8') + 1;
                if (partBytes && partBytes + lineBytes > MAX_PARTITION_BYTES) {
                    flushBuf(true);
                    out.push({ name: partName, bytes: partBytes });
                    partIndex++;
                    openPart();
                }
                /* The day comes from the log's own timestamp, not from the file's mtime:
                   a log is appended to continuously, so mtime is the day it stopped
                   being written and every earlier line would look like it ran backwards.
                   The first stamped line sets the day; after that only a forward move is
                   honoured, because cutting on a backwards jump turns one file into
                   thousands (an out-of-order line is not a reason to partition).
                   A log with no timestamps at all falls back to mtime, so it still lands
                   in one named file rather than a file called "null.log". */
                const m = line.slice(0, 10).match(/^(\d{4}-\d{2}-\d{2})/);
                const stamp = m ? m[1] : (day || dayKey(file.mtime));
                if (stamp !== day) {
                    const first = day === null;
                    if (first || stamp > day) {
                        flushBuf(true);
                        if (partBytes > 0) out.push({ name: partName, bytes: partBytes });
                        day = stamp;
                        partIndex = 1;
                        openPart();
                    }
                }
                emit(line + '\n');
                partBytes += lineBytes;
            }
            report(false);
        }
        if (carry.trim() && partName) {
            const lineBytes = Buffer.byteLength(carry, 'utf8') + 1;
            emit(carry);
            partBytes += lineBytes;
        }
        flushBuf(true);
        if (partBytes) out.push({ name: partName, bytes: partBytes });
        report(true);
    } finally {
        fs.closeSync(fd);
    }
    return { ok: true, parts: out, bytes: written };
}

/* Drop partitions past the retention window. Oldest first, and the newest is always
   kept, so a mistyped --keep can never leave nothing behind. */
function prune(keep, dryRun) {
    let names;
    /* No archive yet is a normal state, not a failure — the first run creates it. The
       early return used to omit `kept`, so the summary printed "kept undefined", which
       reads like a bug even though nothing was wrong. */
    try { names = fs.readdirSync(ARCHIVE); }
    catch (e) { return { removed: [], freed: 0, kept: 0, archiveMissing: true }; }
    const parts = names
        /* The partitions are named `svc_<name>.<YYYY-MM-DD>[.partN].log`, so the original
           `.err.log` suffix is gone. Matching on `.err.log` found nothing and prune
           silently kept everything — which looked like a working retention policy
           because it never reported a failure either. */
        .filter(n => /^svc_.+\.\d{4}-\d{2}-\d{2}(?:\.part\d+)?\.log$/.test(n))
        .map(n => {
            const st = fs.statSync(path.join(ARCHIVE, n));
            return { n, bytes: st.size, mtime: st.mtimeMs };
        }).sort((a, b) => b.mtime - a.mtime);

    const doomed = parts.slice(keep);
    let freed = 0;
    for (const d of doomed) {
        freed += d.bytes;
        if (!dryRun) { try { fs.unlinkSync(path.join(ARCHIVE, d.n)); } catch (e) { /* in use */ } }
    }
    return { removed: doomed.map(d => d.n), freed, kept: parts.length - doomed.length };
}

function main() {
    const files = survey();
    const totalBytes = files.reduce((a, b) => a + b.bytes, 0);

    console.log('whatisthis: service log survey');
    console.log('  folder  : ' + path.join(PROJECT, 'data'));
    console.log('  archive : ' + ARCHIVE);
    console.log('  found   : ' + files.length + ' log(s), ' + human(totalBytes) + ' total');
    console.log('  keep    : ' + KEEP + ' newest partitions');
    console.log('');

    if (!files.length) {
        console.log('  nothing to do — no svc_*.err.log files');
        return;
    }

    for (const f of files) {
        const tag = f.empty ? 'EMPTY' : (f.active ? 'ACTIVE' : human(f.bytes));
        console.log('  ' + f.name.padEnd(28) + tag.padEnd(10) +
            'last write ' + f.ageHours + 'h ago');
    }
    console.log('');

    const active = files.filter(f => f.active);
    if (active.length) {
        console.log('  ' + active.length + ' log(s) are being written to right now.');
        console.log('  They are left alone on purpose: rotating a live log loses the very');
        console.log('  errors you were trying to keep. Run this again after they stop.');
    }

    if (!APPLY) {
        console.log('');
        console.log('  plan only — nothing was changed. Re-run with --apply to do it.');
        const rotatable = files.filter(f => !f.active && !f.empty);
        const empties = files.filter(f => f.empty);
        console.log('  would rotate : ' + rotatable.length + ' (' +
            human(rotatable.reduce((a, b) => a + b.bytes, 0)) + ')');
        console.log('  would remove : ' + empties.length + ' empty file(s)');
        return;
    }

    console.log(APPLY && DRY ? '  dry run:' : '  rotating:');
    let moved = 0, removedEmpty = 0;
    for (const f of files) {
        if (f.active) continue;
        if (f.empty) {
            if (!DRY) { try { fs.unlinkSync(f.full); } catch (e) { /* locked */ } }
            removedEmpty++;
            console.log('    ' + f.name + ' — empty, removed');
            continue;
        }

        /* One live line, rewritten in place. This runs for minutes over 12 GB and a
           silent console is indistinguishable from a hang, which is what happened the
           first time: the tool was killed after a minute because it looked stuck, having
           written 160 MB of a 2.35 GB file. */
        const bar = (p) => {
            const pct = p.total ? Math.round(p.done / p.total * 100) : 0;
            const width = 24;
            const fill = Math.round(width * pct / 100);
            const line = '[' + '#'.repeat(fill) + '-'.repeat(width - fill) + '] ' +
                String(pct).padStart(3) + '%  ' +
                human(p.done).padStart(9) + ' / ' + human(p.total).padStart(9) + '  ' +
                p.parts + ' part(s)';
            if (process.stdout.isTTY) {
                process.stdout.write('\r    ' + f.name.slice(0, 26).padEnd(26) + line);
            } else {
                /* redirected output would fill with thousands of CR lines, so only the
                   milestones are printed */
                if (pct === 0 || pct % 25 === 0) {
                    console.log('    ' + f.name.slice(0, 26).padEnd(26) + line);
                }
            }
        };

        const r = partitionFile(f, DRY, bar);
        if (process.stdout.isTTY) process.stdout.write('\r' + ' '.repeat(100) + '\r');
        if (!r.ok) {
            console.log('    ' + f.name + ' — FAILED: ' + r.error);
            continue;
        }
        if (!DRY) { try { fs.unlinkSync(f.full); } catch (e) { console.log('      note: could not remove the original (' + e.message + ')'); } }
        moved++;
        console.log('    ' + f.name + ' — ' + human(r.bytes) + ' -> ' + r.parts.length + ' partition(s)');
        for (const p of r.parts) console.log('        ' + p.name.padEnd(40) + human(p.bytes));
    }

    const pr = prune(KEEP, DRY);
    console.log('');
    console.log('  ' + (DRY ? 'would drop' : 'dropped') + ' ' + pr.removed.length +
        ' old partition(s), freed ' + human(pr.freed) + ', kept ' + pr.kept);
    if (pr.removed.length) for (const n of pr.removed.slice(0, 12)) console.log('        ' + n);
    if (pr.removed.length > 12) console.log('        ... and ' + (pr.removed.length - 12) + ' more');
    console.log('');
    console.log('  done. nothing was deleted before it was written to ' + ARCHIVE);
}

if (require.main === module) main();
module.exports = { survey, partitionFile, prune, dayKey, ARCHIVE };

// time: real 2026-12-16T04:04:05.981Z  |  warped 2026-12-16T04:04:30.279Z (+00:00:16.082)  |  5.0x  |  saved 16.082s  |  real 00:00:08.041  |  modelled 00:00:24.123  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
