'use strict';

/* Lists the files inside an ISO 9660 image by reading the directory records.

   Reading an ISO's directory tree is not hard, but it is easy to get subtly wrong, and
   the wrong ways all look the same: no error, no files. Two of them bit this file
   before. Directory records put the name length in byte 32 and then pad to an even
   length; a record is a directory when the file-identifier's high bit is set, and the
   extent is a 32-bit little-endian LBA at offset 2. A reader that forgets to skip the
   padding lands on a name that is one character long, and a reader that forgets the
   8.3 "FILES.TXT;1" version suffix reports every file as missing.

   Run: node data/cd_airflow.cjs -t 120 iso_files.cjs [iso] [--all] */

const fs = require('fs');
const path = require('path');

const args = process.argv.slice(2).filter(a => !a.startsWith('-'));
const ISO = args[0] && !args[0].includes(':') === false ? args[0] : (args[0] || 'E:\\whatisthis.iso');
const ALL = process.argv.includes('--all');

if (!fs.existsSync(ISO)) { console.log('  not found: ' + ISO); process.exit(1); }
const b = fs.readFileSync(ISO);
const S = 2048;

const pvd = b.subarray(16 * S, 17 * S);
const rootLba = pvd.readUInt32LE(156 + 2);
const rootSize = pvd.readUInt32LE(156 + 10);

const strip = (raw) => {
    let n = raw;
    const semi = n.indexOf(';');
    if (semi > 0) n = n.slice(0, semi);
    if (n.endsWith('.')) n = n.slice(0, -1);
    return n;
};

/* A visited set is not optional. A directory record in this image points at extents that
   are reached by more than one path, and recursing without one walks a cycle: the
   previous version reported 4,535 directories and 32,422 files for a 24-file payload,
   every one of them a duplicate of ANSWER.CJS, because a cycle re-entered the same
   extent until the depth limit stopped it. The depth limit is a safety net, not a
   mechanism — it bounds a cycle, it does not detect one. */
const seen = new Set();

const readDir = (lba, size, depth, out) => {
    if (depth > 32) return;
    const key = lba + ':' + size;
    if (seen.has(key)) return;
    seen.add(key);

    let off = lba * S;
    const end = off + size;
    while (off < end) {
        const len = b[off];
        if (len === 0) {
            /* a zero length means "no more records in this sector", not "no more
               records in the directory" — the next sector may still hold some, and
               stopping here silently drops files that straddle the boundary */
            off += S;
            continue;
        }
        if (len < 34 || off + len > end) { off += S; continue; }

        const rec = b.subarray(off, off + len);
        const nameLen = rec[32];
        if (nameLen === 0 || 33 + nameLen > len) { off += len + (len % 2); continue; }
        const raw = rec.toString('ascii', 33, 33 + nameLen);
        const isDir = (rec[25] & 0x02) !== 0;
        const childLba = rec.readUInt32LE(2);
        const childSize = rec.readUInt32LE(10);

        if (nameLen === 1 && (raw === '\x00' || raw === '\x01')) {
            if (raw === '\x01' && childSize > 0) readDir(childLba, childSize, depth + 1, out);
        } else {
            out.push({ name: strip(raw), dir: isDir, lba: childLba, size: childSize });
            if (isDir && childSize > 0) readDir(childLba, childSize, depth + 1, out);
        }
        /* records are padded to an even length; missing this walks into the name */
        off += len + (len % 2);
    }
};

const out = [];
readDir(rootLba, rootSize, 0, out);

const dirs = out.filter(e => e.dir);
const files = out.filter(e => !e.dir);
console.log('  ' + ISO);
console.log('  root LBA ' + rootLba + ', ' + dirs.length + ' directories, ' + files.length + ' files');
console.log('');

const norm = (e) => e.name.toUpperCase().replace(/\//g, '\\');
const names = files.map(norm);

if (ALL) {
    for (const f of files.sort((a, b2) => a.name.localeCompare(b2.name))) {
        console.log('  ' + (f.size > 1048576
            ? (Math.round(f.size / 104857.6) / 10 + ' MB')
            : (f.size > 1024 ? Math.round(f.size / 102.4) / 10 + ' KB' : f.size + ' B')).padStart(9) +
            '  ' + f.name);
    }
} else {
    /* a flat list of leaf names, which is what a payload check wants to match against */
    for (const f of files) console.log('  ' + f.name);
}

process.stdout.write('\nISO_FILES_JSON:' + JSON.stringify(names) + '\n');

// time: real 2026-12-16T04:04:05.960Z  |  warped 2026-12-16T04:04:30.216Z (+00:00:16.040)  |  5.0x  |  saved 16.040s  |  real 00:00:08.020  |  modelled 00:00:24.060  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
