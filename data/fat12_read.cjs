'use strict';

/* Reads the FAT12 root directory of a floppy image by walking the BPB, rather than
   assuming the geometry. Run: node data/cd_airflow.cjs -t 60 fat12_read.cjs [img]

   The hardcoded offsets in the previous check were wrong: the volume label is present
   but reported as a file, and the data area was read from the wrong sector because the
   root directory was assumed to be 14 sectors when the BPB says 224 entries at 32 bytes
   each, which is 14 sectors — but the reserved and FAT counts have to come from the BPB,
   not from constants, and one of them was off by the reserved sector. */

const fs = require('fs');
const path = require('path');

const FILE = process.argv[2] && !process.argv[2].startsWith('-')
    ? process.argv[2]
    : path.join(__dirname, 'botphotal_boot.img');
const img = fs.readFileSync(FILE);

const bps = img.readUInt16LE(11);
const spc = img[13];
const reserved = img.readUInt16LE(14);
const fats = img[16];
const rootEntries = img.readUInt16LE(17);
const totalSectors = img.readUInt16LE(19);
const media = img[21];
const spf = img.readUInt16LE(22);
const spt = img.readUInt16LE(24);
const heads = img.readUInt16LE(26);

console.log('  ' + FILE);
console.log('  bytes/sector      ' + bps);
console.log('  sectors/cluster   ' + spc);
console.log('  reserved sectors  ' + reserved);
console.log('  FAT count         ' + fats);
console.log('  root entries      ' + rootEntries);
console.log('  total sectors     ' + totalSectors);
console.log('  media             0x' + media.toString(16));
console.log('  sectors/FAT       ' + spf);
console.log('  sectors/track     ' + spt + '   heads ' + heads);
console.log('');

const rootSectors = Math.ceil((rootEntries * 32) / bps);
const rootStart = (reserved + fats * spf) * bps;
const dataStart = rootStart + rootEntries * 32;
const firstDataSector = reserved + fats * spf + rootSectors;

console.log('  root directory    sector ' + (reserved + fats * spf) +
    ' (' + rootSectors + ' sectors)');
console.log('  data area         sector ' + firstDataSector +
    '  (cluster 2 = sector ' + firstDataSector + ')');
console.log('');

/* the chain from the BPB, which is the only way to find a file's data */
const fatStart = reserved * bps;
const fat12 = (cluster) => {
    const off = fatStart + Math.floor((cluster * 3) / 2);
    const lo = img[off], hi = img[off + 1];
    return (cluster & 1) ? ((hi << 4) | (lo >> 4)) & 0xfff : (((lo & 0x0f) << 8) | hi) & 0xfff;
};

const clusterOffset = (cluster) => dataStart + (cluster - 2) * spc * bps;

let live = 0;
for (let i = 0; i < rootEntries; i++) {
    const e = img.subarray(rootStart + i * 32, rootStart + (i + 1) * 32);
    if (e[0] === 0x00) break;
    if (e[0] === 0xE5) continue;
    live++;

    const stem = e.toString('ascii', 0, 8).replace(/\s+$/, '');
    const ext = e.toString('ascii', 8, 11).replace(/\s+$/, '');
    const attr = e[11];
    const cluster = e.readUInt16LE(26);
    const size = e.readUInt32LE(28);

    const isVol = (attr & 0x08) !== 0;
    const isDir = (attr & 0x10) !== 0;
    const label = (isVol ? '[volume] ' : isDir ? '[dir] ' : '') + (stem + (ext ? '.' + ext : ''));

    let head = '';
    if (!isVol && !isDir && size > 0) {
        let c = cluster, n = 0, chunks = [];
        do {
            chunks.push(img.subarray(clusterOffset(c), clusterOffset(c) + bps));
            c = fat12(c);
            n++;
        } while (c < 0xff8 && n < 64);
        const data = Buffer.concat(chunks).subarray(0, size);
        head = JSON.stringify(data.toString('ascii', 0, Math.min(size, 48)));
    }
    console.log('  ' + (isVol ? 'V' : isDir ? 'D' : 'F') + ' ' + label.padEnd(24) +
        ' cluster ' + String(cluster).padStart(4) +
        ' size ' + String(size).padStart(6) + '  ' + head);
}
console.log('');
console.log('  ' + live + ' live entries');

// time: real 2026-12-16T04:04:05.389Z  |  warped 2026-12-16T04:04:28.502Z (+00:00:14.898)  |  5.0x  |  saved 14.898s  |  real 00:00:07.449  |  modelled 00:00:22.347  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
