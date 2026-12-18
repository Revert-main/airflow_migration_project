'use strict';

/* Reproduces the installer's rename mapping against a real ISO, without installing.
   Run: node data/cd_airflow.cjs -t 90 rename_map_probe.cjs [iso]

   The installer renames a copied 8.3 tree back to its real names, driven by a manifest
   on the disc. This does the same arithmetic against the image and prints which entries
   resolve, so the mapping can be checked without a service install — the first three
   attempts at that mapping all failed, each in a way that only showed up during an
   install minutes in. */

const fs = require('fs');
const path = require('path');

const ISO = process.argv[2] && process.argv[2].indexOf('.iso') !== -1
    ? process.argv[2] : 'E:\\whatisthis.iso';
if (!fs.existsSync(ISO)) { console.log('  not found: ' + ISO); process.exit(1); }

const b = fs.readFileSync(ISO);
const S = 2048;

/* ---- the disc's level-1 tree, from the directory records ---- */
const dir = (lba) => {
    const out = [];
    let off = lba * S;
    for (let i = 0; i < 256; i++) {
        const len = b[off];
        if (!len) break;
        if (off + len > b.length) break;
        const nlen = b[off + 32];
        out.push({
            n: b.toString('ascii', off + 33, off + 33 + nlen).replace(/;1$/, ''),
            lba: b.readUInt32LE(off + 2),
            flags: b[off + 25]
        });
        off += len + (len % 2);
    }
    return out;
};

const pvd = b.subarray(16 * S, 17 * S);
const rootLba = pvd.readUInt32LE(158);

const walk = (lba, prefix) => {
    const found = new Map();
    for (const e of dir(lba)) {
        if (!e.n || e.n === '\x00' || e.n === '\x01') continue;
        const p = prefix ? prefix + '\\' + e.n : e.n;
        found.set(p.toUpperCase(), e);
        if (e.flags & 0x02) for (const [k, v] of walk(e.lba, p)) found.set(k, v);
    }
    return found;
};
const tree = walk(rootLba, '');

/* ---- the manifest, out of the image ---- */
const manifestEntry = [...tree.entries()].find(([k]) => k.indexOf('PAYLOAD') === 0);
if (!manifestEntry) {
    console.log('  no PAYLOAD* entry at the disc root. The root holds:');
    for (const k of [...tree.keys()].sort()) console.log('    ' + k);
    process.exit(1);
}
const me = manifestEntry[1];
const manifest = JSON.parse(b.toString('utf8', me.lba * S, me.lba * S + me.size));

/* ---- the truncation, as the installer performs it ---- */
const truncate = (rel) => rel.split('/').map((p) => {
    const dot = p.lastIndexOf('.');
    if (dot > 0 && dot < p.length - 1) {
        return p.slice(0, dot).toUpperCase().slice(0, 8) + '.' +
            p.slice(dot + 1).toUpperCase().slice(0, 3);
    }
    return p.toUpperCase().slice(0, 8);
}).join('\\');

console.log('  ' + ISO);
console.log('  manifest: ' + manifest.files.length + ' entries, read from LBA ' + me.lba);
console.log('  the disc holds ' + tree.size + ' entries under the level-1 tree');
console.log('');
console.log('  entry -> the path the installer looks for -> on the disc?');
let ok = 0;
const missing = [];
for (const rel of manifest.files.slice().sort()) {
    const t = truncate(rel);
    const there = tree.has(t.toUpperCase());
    if (there) ok++; else missing.push(rel + ' -> ' + t);
    console.log('    ' + (there ? 'yes ' : 'NO  ') + rel.padEnd(44) + ' -> ' + t);
}
console.log('');
console.log('  ' + ok + ' of ' + manifest.files.length + ' resolve');
if (missing.length) {
    console.log('  the ones that do not:');
    for (const m of missing) console.log('    ' + m);
    console.log('');
    console.log('  the disc\'s own paths, for comparison:');
    for (const k of [...tree.keys()].sort()) console.log('    ' + k);
}
process.exit(missing.length ? 1 : 0);

// time: real 2026-12-16T04:04:06.090Z  |  warped 2026-12-16T04:04:30.606Z (+00:00:16.300)  |  5.0x  |  saved 16.300s  |  real 00:00:08.150  |  modelled 00:00:24.450  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
