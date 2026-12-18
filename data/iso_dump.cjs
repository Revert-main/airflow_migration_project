'use strict';

/* Reads a built image back, byte by byte, instead of asserting. Run with --keep to leave
   the image in place:  node data/cd_airflow.cjs -t 60 iso_dump.cjs --keep */

const fs = require('fs');
const os = require('os');
const path = require('path');
const iso = require('./iso9660.cjs');
const el = require('./eltorito.cjs');

const KEEP = process.argv.includes('--keep');
const st = fs.mkdtempSync(path.join(os.tmpdir(), 'bj-dump-'));
fs.writeFileSync(path.join(st, 'a.txt'), 'hello', 'ascii');

const fl = el.buildFloppyImage([{ name: 'INSTALL.CMD', data: Buffer.from('x', 'ascii') }]);
const out = path.join(st, 't.iso');
const r = iso.writeIso(out, st, { bootImage: fl });
const b = fs.readFileSync(out);

const hex = (buf, n) => [...buf.subarray(0, n)].map(x => x.toString(16).padStart(2, '0')).join(' ');

console.log('  file: ' + out);
console.log('  length: ' + b.length + ' bytes = ' + (b.length / 2048) + ' logical blocks');
console.log('');
console.log('  blocks 15..18:');
for (let i = 15; i < 19; i++) {
    const o = i * 2048;
    console.log('    block ' + i + '  id=' + b[o] + '  magic=' + JSON.stringify(b.toString('ascii', o + 1, o + 6)));
}
console.log('');
const p = 16 * 2048;
console.log('  PVD volume space size (LE 80) = ' + b.readUInt32LE(p + 80));
console.log('  PVD boot record @0x47: ' + hex(b.subarray(p + 0x47, p + 0x47 + 0x28), 0x28));
console.log('  PVD L path table (LE 140) = ' + b.readUInt32LE(p + 140));
console.log('  PVD M path table (BE 148) = ' + b.readUInt32BE(p + 148));
console.log('  PVD root record (156) lba = ' + b.readUInt32LE(p + 156 + 2));
console.log('');

const cat = b.subarray(17 * 2048, 18 * 2048);
console.log('  catalog @ block 17, first 48 bytes:');
console.log('    ' + hex(cat, 48));
console.log('    signature 0x1E..0x1F = ' + hex(cat.subarray(0x1e, 0x20), 2));
console.log('    catalog lba 0x1A       = ' + cat.readUInt32LE(0x1a));
console.log('    device media 0x24      = ' + cat[0x24]);
console.log('    device lba 0x28        = ' + cat.readUInt32LE(0x28));
console.log('    device bootable 0x27   = ' + cat[0x27]);
console.log('');

console.log('  r.boot = ' + JSON.stringify(r.boot));
console.log('  FLOPPY_SECTORS = ' + el.FLOPPY_SECTORS + '  (=' + (el.FLOPPY_SECTORS * 512) + ' bytes)');
console.log('  boot image on disk at block ' + r.boot.imageLba +
    ' -> byte ' + (r.boot.imageLba * 2048));
console.log('  does the image contain it? ' +
    b.subarray(r.boot.imageLba * 2048, r.boot.imageLba * 2048 + 16).equals(fl.subarray(0, 16)));
console.log('  where does the floppy image actually sit? scan for its boot signature 0xEB:');
for (let i = 0; i + 1 < b.length; i += 512) {
    if (b[i] === 0xeb && b[i + 1] === 0x3c && b[i + 2] === 0x90) {
        console.log('    found at byte ' + i + ' = block ' + (i / 2048) + ' sector ' + (i / 512));
        break;
    }
}
console.log('');
console.log('  total blocks in the file: ' + (b.length / 2048) +
    '   blocks the PVD declares: ' + b.readUInt32LE(p + 80));

if (!KEEP) { try { fs.rmSync(st, { recursive: true, force: true }); } catch (e) { /* best effort */ } }

// time: real 2026-12-16T04:04:05.959Z  |  warped 2026-12-16T04:04:30.212Z (+00:00:16.037)  |  5.0x  |  saved 16.037s  |  real 00:00:08.019  |  modelled 00:00:24.056  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
