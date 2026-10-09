'use strict';
/* What byte does each volume descriptor on the real ISO start with, and does a reader
   walking the descriptor set from LBA 16 reach Joliet? AGENTS.md:61 claims it does not,
   so the bytes are read off the disc rather than reasoned about. */
const fs = require('fs');

const ISO = process.argv[2] || 'E:\\whatisthis.iso';
const fd = fs.openSync(ISO, 'r');
const S = 2048;
const TYPE = {
    0x00: 'Primary Volume Descriptor (or Boot Record)',
    0x01: 'Supplementary Volume Descriptor (Joliet)',
    0x02: 'Volume Descriptor Set Terminator',
    0xff: 'Boot Record',
};

console.log('descriptor chain on ' + ISO + '\n');
let sawJoliet = false;
for (let lba = 16; lba <= 24; lba++) {
    const b = Buffer.alloc(S);
    fs.readSync(fd, b, 0, S, lba * S);
    const type = b[0];
    const id = b.toString('latin1', 1, 6);
    if (id !== 'CD001') { console.log('LBA ' + lba + '  id=' + JSON.stringify(id) + '  (not CD001, walk stops)'); break; }

    let what = TYPE[type] || ('type 0x' + type.toString(16));
    /* A boot record and a PVD both start with 0x00; the discriminator is byte 7. */
    if (type === 0x00 && b.toString('latin1', 7, 30).indexOf('EL TORITO') === 0) what = 'El Torito Boot Record (type byte 0x00)';
    if (type === 0x01) sawJoliet = true;

    const extra = [];
    if (what.indexOf('Boot Record') !== -1) {
        extra.push('bootID@7=' + JSON.stringify(b.toString('latin1', 7, 30).replace(/\0+$/g, '')));
        extra.push('catalogPtr@0x47=' + b.readUInt32LE(0x47));
    }
    if (type === 0x01) {
        extra.push('escape@0x88=' + [b[0x88], b[0x89], b[0x8a], b[0x8b]].map(x => '$' + String.fromCharCode(x)).join(''));
        extra.push('root@0x28=' + JSON.stringify(b.toString('latin1', 0x28, 0x28 + 32).replace(/\0+$/g, '')));
    }
    console.log('LBA ' + String(lba).padStart(2) + '  byte0=0x' + type.toString(16).padStart(2, '0') + '  ' + what + (extra.length ? '\n         ' + extra.join('   ') : ''));
    if (type === 0x02) { console.log('  (terminator: walk of the descriptor set ends here)'); break; }
}
fs.closeSync(fd);

console.log('\nJoliet descriptor reached by a straight walk from LBA 16: ' + (sawJoliet ? 'YES' : 'NO'));
process.exit(0);
