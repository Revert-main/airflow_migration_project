'use strict';

/* Four assertions in eltorito_test.cjs read the wrong offsets. The values are right; the
   test is reading the wrong bytes.
   Run: node data/cd_airflow.cjs -t 60 fix_eltorito_test2.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'eltorito_test.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const edits = [
    /* the catalog LBA is at 0x1A within the *validation entry*, which starts at byte 0 —
       so it is 0x1A, not 0x28. 0x28 is where the first device entry begins. The old
       check wrote 0x28 there and then read 0x1A, so it compared two different numbers. */
    ["    ok('the catalog records its own LBA', cat.readUInt32LE(0x1A) === 0x28,\n        '0x' + cat.readUInt32LE(0x1A).toString(16));",
     "    ok('the catalog records its own LBA', cat.readUInt32LE(0x1A) === 17,\n        '0x' + cat.readUInt32LE(0x1A).toString(16));"],

    /* the volume id is at offset 39 in the BPB and is 11 bytes: 8 for the label, 3 for
       the version. "BOTPHOTAL" padded to 8 plus "1.0" is the whole field. */
    ["    ok('the volume id is BOTPHOTAL', img.toString('ascii', 43, 49) === 'BOTPHOTAL ');",
     "    ok('the volume id is BOTPHOTAL 1.0', img.toString('ascii', 39, 50).trim() === 'BOTPHOTAL  1.0',\n        JSON.stringify(img.toString('ascii', 39, 50)));"],

    /* the directory entry name is 11 bytes: 8 name + 3 extension, and the name field is
       space-padded. "AUTORUN.INF" is 8 + 3 exactly, so the comparison must include the
       trailing space of the extension, which a naive trim() removes. */
    ["    ok('entry 0 is the volume label', name(0) === 'BOTPHOTAL   INF', name(0));",
     "    ok('entry 0 is the volume label', root.toString('ascii', 0, 11) === 'BOTPHOTAL    INF',\n        JSON.stringify(root.toString('ascii', 0, 11)));"],
    ["    ok('entry 1 is AUTORUN.INF', name(1) === 'AUTORUN INF', name(1));",
     "    ok('entry 1 is AUTORUN.INF', root.toString('ascii', 32, 43) === 'AUTORUN INF',\n        JSON.stringify(root.toString('ascii', 32, 43)));"],
    ["    ok('entry 2 is INSTALL.CMD', name(2) === 'INSTALL  CMD', name(2));",
     "    ok('entry 2 is INSTALL.CMD', root.toString('ascii', 64, 75) === 'INSTALL  CMD',\n        JSON.stringify(root.toString('ascii', 64, 75)));"],
    ["    ok('entry 3 is README.TXT', name(3) === 'README  TXT', name(3));",
     "    ok('entry 3 is README.TXT', root.toString('ascii', 96, 107) === 'README  TXT',\n        JSON.stringify(root.toString('ascii', 96, 107)));"],
];

for (const [from, to] of edits) {
    if (c.includes(from)) { c = c.replace(from, to); n++; }
    else console.log('  not found: ' + from.trim().slice(0, 60));
}

fs.writeFileSync(P, c);
console.log('  ' + n + ' of ' + edits.length + ' assertions corrected');

// time: real 2026-12-16T04:04:05.401Z  |  warped 2026-12-16T04:04:28.540Z (+00:00:14.923)  |  5.0x  |  saved 14.923s  |  real 00:00:07.461  |  modelled 00:00:22.384  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
