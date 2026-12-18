'use strict';

/* Reads an ISO the way a reader does — directory records, then extents — and prints what
   is actually where. For when a mounted image lists files but cannot read them.
   Run: node data/cd_airflow.cjs -t 120 iso_probe.cjs [iso] */

const fs = require('fs');
const path = require('path');

const ISO = process.argv[2] && process.argv[2].indexOf('.iso') !== -1
    ? process.argv[2] : 'E:\\whatisthis.iso';

if (!fs.existsSync(ISO)) { console.log('  not found: ' + ISO); process.exit(1); }
const b = fs.readFileSync(ISO);
const S = 2048;

const be = (buf) => {
    let s = '';
    for (let i = 0; i + 1 < buf.length; i += 2) s += String.fromCharCode(buf.readUInt16BE(i));
    return s;
};

function dir(lba, joliet) {
    const out = [];
    let off = lba * S;
    for (let i = 0; i < 64; i++) {
        const len = b[off];
        if (!len) break;
        if (off + len > b.length) break;
        const nlen = b[off + 32];
        const raw = b.subarray(off + 33, off + 33 + nlen);
        out.push({
            name: joliet ? be(raw) : raw.toString('ascii'),
            lba: b.readUInt32LE(off + 2),
            size: b.readUInt32LE(off + 10),
            flags: b[off + 25]
        });
        off += len + (len % 2);
    }
    return out;
}

const pvd = b.subarray(16 * S, 17 * S);
const svd = b.subarray(18 * S, 19 * S);
console.log('  ' + ISO);
console.log('  ' + b.length + ' bytes, ' + (b.length / S) + ' blocks');
console.log('');
console.log('  PVD root at LBA ' + pvd.readUInt32LE(158) +
    '   SVD root at LBA ' + svd.readUInt32LE(158));
console.log('  PVD volume space size: ' + pvd.readUInt32LE(80) +
    '   the file has ' + (b.length / S));
console.log('');

const roots = { 'level-1 (PVD)': pvd.readUInt32LE(158), 'Joliet (SVD)': svd.readUInt32LE(158) };

for (const [label, lba] of Object.entries(roots)) {
    const entries = dir(lba, label.indexOf('Joliet') !== -1);
    const files = entries.filter(e => !(e.flags & 0x02) && e.name && !/^[\x00\x01]$/.test(e.name));
    console.log('  ' + label + ': ' + files.length + ' files');
    for (const f of files) {
        const inRange = f.lba * S + f.size <= b.length;
        let head = '(out of range)';
        if (inRange) head = JSON.stringify(b.toString('ascii', f.lba * S, f.lba * S + 24));
        const zeros = inRange ? b.slice(f.lba * S, f.lba * S + f.size).every(x => x === 0) : null;
        console.log('    ' + f.name.padEnd(18) +
            ' lba=' + String(f.lba).padStart(6) +
            ' size=' + String(f.size).padStart(8) +
            (zeros ? '  ALL ZEROS' : '') +
            (inRange ? '' : '  OUT OF RANGE') +
            '  ' + head);
    }
    console.log('');
}

console.log('  the file data, by scanning for known content:');
for (const needle of ['whatisthis', 'Bot-Photal', 'use strict']) {
    const at = b.indexOf(Buffer.from(needle, 'ascii'));
    console.log('    ' + JSON.stringify(needle) + ' first at byte ' + at +
        (at >= 0 ? ' = LBA ' + (at / S) : ''));
}
console.log('');
console.log('  the last 8 blocks, where the boot image should be:');
for (let i = 0; i < 8; i++) {
    const lba = (b.length / S) - 1 - i;
    const o = lba * S;
    console.log('    LBA ' + String(lba).padStart(6) + ': ' +
        b.toString('hex', o, o + 8).match(/../g).join(' '));
}

// time: real 2026-12-16T04:04:05.963Z  |  warped 2026-12-16T04:04:30.224Z (+00:00:16.045)  |  5.0x  |  saved 16.045s  |  real 00:00:08.023  |  modelled 00:00:24.068  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
