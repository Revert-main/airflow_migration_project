'use strict';

/* Extracts the boot image out of a built ISO and lists its FAT12 contents, so the floppy
   can be inspected without a BIOS and without mounting anything.
   Run: node data/cd_airflow.cjs -t 120 iso_extract.cjs [iso] [outDir] */

const fs = require('fs');
const os = require('os');
const path = require('path');
const el = require('./eltorito.cjs');

const ISO = process.argv[2] && !process.argv[2].startsWith('-') ? process.argv[2] : 'E:\\whatisthis.iso';
const OUT = process.argv[3] && !process.argv[3].startsWith('-')
    ? process.argv[3]
    : fs.mkdtempSync(path.join(os.tmpdir(), 'bj-fdd-'));

if (!fs.existsSync(ISO)) { console.log('  not found: ' + ISO); process.exit(1); }
const b = fs.readFileSync(ISO);
const S = 2048;

/* The catalog is not at a fixed sector: block 17 is the boot record, and its pointer to
   the catalog is a 32-bit little-endian dword at 0x47. Reading a constant 17 here once
   returned the boot record as if it were a catalog, and the 0x88 check below failed on
   the descriptor's own type byte. */
const br = b.subarray(17 * S, 18 * S);
if (br[0] !== 0 || br.toString('ascii', 1, 6) !== 'CD001') {
    console.log('  block 17 is not a boot record'); process.exit(1);
}
const catLba = br.readUInt32LE(0x47);
const cat = b.subarray(catLba * S, (catLba + 1) * S);
if (cat[0x20] !== 0x88) { console.log('  LBA ' + catLba + ' is not a bootable catalog'); process.exit(1); }
const imgLba = cat.readUInt32LE(0x28);
const floppy = b.subarray(imgLba * S, imgLba * S + el.FLOPPY_BYTES);

const imgOut = path.join(OUT, 'boot.img');
fs.writeFileSync(imgOut, floppy);
console.log('  extracted ' + el.FLOPPY_BYTES + ' bytes from LBA ' + imgLba + ' to ' + imgOut);

/* pull the files out by walking the chain, so the extracted .inf can be read as text */
const bps = floppy.readUInt16LE(11);
const spc = floppy[13];
const reserved = floppy.readUInt16LE(14);
const fats = floppy[16];
const rootEntries = floppy.readUInt16LE(17);
const spf = floppy.readUInt16LE(22);
const rootStart = (reserved + fats * spf) * bps;
const dataStart = rootStart + rootEntries * 32;
const fatStart = reserved * bps;

const fat12 = (cluster) => {
    const off = fatStart + Math.floor((cluster * 3) / 2);
    const lo = floppy[off], hi = floppy[off + 1];
    return (cluster & 1) ? (((hi << 4) | (lo >> 4))) & 0xfff : ((((lo & 0x0f) << 8) | hi)) & 0xfff;
};
const clusterOffset = (c) => dataStart + (c - 2) * spc * bps;

let n = 0;
for (let i = 0; i < rootEntries; i++) {
    const e = floppy.subarray(rootStart + i * 32, rootStart + (i + 1) * 32);
    if (e[0] === 0x00) break;
    if (e[0] === 0xE5) continue;
    const attr = e[11];
    if (attr & 0x08) { console.log('  [volume] ' + e.toString('ascii', 0, 11)); continue; }
    if (attr & 0x10) { console.log('  [dir]'); continue; }

    const stem = e.toString('ascii', 0, 8).replace(/\s+$/, '');
    const ext = e.toString('ascii', 8, 11).replace(/\s+$/, '');
    const name = stem + (ext ? '.' + ext : '');
    const size = e.readUInt32LE(28);
    let c = e.readUInt16LE(26), chunks = [], guard = 0;
    do {
        chunks.push(floppy.subarray(clusterOffset(c), clusterOffset(c) + bps));
        c = fat12(c);
    } while (c < 0xff8 && ++guard < 64);
    const data = Buffer.concat(chunks).subarray(0, size);
    fs.writeFileSync(path.join(OUT, name), data);
    console.log('  ' + name.padEnd(14) + String(size).padStart(6) + ' bytes  ->  ' +
        JSON.stringify(data.toString('ascii', 0, Math.min(size, 40))));
    n++;
}
console.log('  ' + n + ' files extracted to ' + OUT);
console.log('');
console.log('  the extracted image can be read with:');
console.log('    node data/cd_airflow.cjs -t 60 fat12_read.cjs "' + imgOut + '"');

// time: real 2026-12-16T04:04:05.959Z  |  warped 2026-12-16T04:04:30.214Z (+00:00:16.039)  |  5.0x  |  saved 16.039s  |  real 00:00:08.019  |  modelled 00:00:24.058  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
