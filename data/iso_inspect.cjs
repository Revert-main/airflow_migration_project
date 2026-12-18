'use strict';

/* Reads the built ISO back off the disk and checks the boot structures that are actually
   in the file, not the ones a fresh build put in a temporary directory.
   Run: node data/cd_airflow.cjs -t 120 iso_inspect.cjs [path] */

const fs = require('fs');
const path = require('path');

const FILE = process.argv[2] && !process.argv[2].startsWith('-')
    ? process.argv[2]
    : 'E:\\whatisthis.iso';
const el = require('./eltorito.cjs');

if (!fs.existsSync(FILE)) {
    console.log('  not found: ' + FILE);
    process.exit(1);
}

const b = fs.readFileSync(FILE);
const S = 2048;
let pass = 0, fail = 0;
const ok = (what, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + what); }
    else { fail++; console.log('  FAIL  ' + what + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

console.log('  ' + FILE);
console.log('  ' + b.length + ' bytes, ' + (b.length / S) + ' logical blocks, ' +
    Math.round(b.length / 1024 / 1024 * 10) / 10 + ' MB');

/* the descriptor set */
const pvd = b.subarray(16 * S, 17 * S);
ok('block 16 is the primary volume descriptor',
    pvd[0] === 1 && pvd.toString('ascii', 1, 6) === 'CD001');
ok('the volume space size matches the file',
    pvd.readUInt32LE(80) * S === b.length, pvd.readUInt32LE(80) + ' vs ' + (b.length / S));
ok('the logical block size is 2048', pvd.readUInt16LE(128) === 2048, pvd.readUInt16LE(128));

/* Block 17 is a boot RECORD, not the catalog. It always was meant to be — a type 0
 * descriptor whose offset 0x47 carries the catalog's LBA — but nothing wrote one, so the
 * catalog was placed at 17 instead and this check passed by coincidence on a block that was
 * never a boot record. Now that the record exists, following its pointer is the only way to
 * find the catalog: block 17 is the descriptor and the catalog is wherever it says. Reading
 * 17 directly now reports a boot record as a catalog, which is how fifteen checks came back
 * failing after the fix rather than before it. */
const br = b.subarray(17 * S, 18 * S);
ok('block 17 is the boot record',
    br[0] === 0 && br.toString('ascii', 1, 6) === 'CD001',
    '0x' + (br[0] || 0).toString(16) + ' ' + JSON.stringify(br.toString('ascii', 1, 6)));
ok('the boot record names El Torito',
    br.toString('ascii', 7, 30) === 'EL TORITO SPECIFICATION',
    JSON.stringify(br.toString('ascii', 7, 30)));
const catLba = br.readUInt32LE(0x47);
ok('the boot record points at the catalog', catLba > 19 && catLba < b.length / S, String(catLba));
const cat = catLba > 0 && catLba < b.length / S
    ? b.subarray(catLba * S, (catLba + 1) * S)
    : Buffer.alloc(S);
ok('the catalog sits outside the descriptor chain', catLba >= 20, String(catLba));
/* Validation entry, El Torito §2.1: 0x01 at 0, platform at 1, 0x55AA at 0x1E, and a
   checksum word at 0x1C such that every 16-bit word of the entry sums to zero. The
   entry carries no LBA — the pointer to this sector lives in the boot record above. */
let catSum = 0;
for (let i = 0; i < 32; i += 2) catSum = (catSum + cat.readUInt16LE(i)) & 0xffff;
ok('the catalog starts with a validation entry',
    cat[0] === 0x01 && cat[1] === 0x00,
    cat.toString('hex', 0, 2));
ok('the validation entry has the 0x55AA key bytes',
    cat[0x1e] === 0x55 && cat[0x1f] === 0xaa,
    cat.toString('hex', 0x1e, 0x20));
ok('the validation entry checksum sums to zero', catSum === 0, catSum);

const svd = b.subarray(18 * S, 19 * S);
ok('block 18 is the Joliet descriptor',
    svd[0] === 2 && svd.toString('ascii', 1, 6) === 'CD001');
ok('the Joliet escape sequence is %/@',
    svd[88] === 0x25 && svd[89] === 0x2f && svd[90] === 0x40,
    [88, 89, 90].map(i => svd[i].toString(16)).join(' '));
const term = b.subarray(19 * S, 20 * S);
ok('block 19 is the descriptor terminator',
    term[0] === 255 && term.toString('ascii', 1, 6) === 'CD001');

/* the boot image */
ok('the device entry is marked bootable', cat[0x20] === 0x88, '0x' + cat[0x20].toString(16));
ok('the device entry says floppy emulation', cat[0x21] === el.MEDIA.FLOPPY, cat[0x21]);
const imgLba = cat.readUInt32LE(0x28);
ok('the image LBA is inside the volume', imgLba > 19 && (imgLba + el.FLOPPY_SECTORS) <= b.length / S,
    imgLba + ' + ' + el.FLOPPY_SECTORS + ' vs ' + (b.length / S));

/* Sized to what is there. subarray does not fail when the range runs past the end, it
 * returns a short buffer — so a floppy image that was not where the catalog said would
 * arrive here truncated and readUInt16LE(0x1fe) would throw ERR_BUFFER_OUT_OF_BOUNDS from
 * a line that cannot possibly be out of bounds. The signature check reports it as a missing
 * signature instead, which is what it actually is. */
const imgInRange = imgLba > 19 && (imgLba * S + el.FLOPPY_BYTES) <= b.length;
const floppy = imgInRange ? b.subarray(imgLba * S, imgLba * S + el.FLOPPY_BYTES) : Buffer.alloc(0);
ok('the boot image is inside the volume', imgInRange,
    imgLba + ' + ' + el.FLOPPY_BYTES + ' vs ' + b.length + ' bytes');
/* Guarded rather than thrown. Every check below reads the boot image, and an image that is
 * not there makes all of them throw from inside a line that cannot be out of bounds — which
 * is how a wrong LBA turned into ERR_BUFFER_OUT_OF_BOUNDS and read as a crash instead of as
 * "the catalog points at nothing". One flag, and the rest of the block is skipped. */
if (!imgInRange) {
    for (const label of ['the boot image has the 0xAA55 signature',
        'the boot sector starts with a short jump', 'the volume id reads BOTPHOTAL 1.0',
        'the FAT media descriptor is 0xF8', 'the second FAT matches the first',
        'the boot image has a root directory', 'the boot image carries AUTORUN.INF',
        'the boot image carries INSTALL.CMD', 'the volume label is an attribute, not a file']) {
        ok(label, false, 'skipped: no boot image at LBA ' + imgLba);
    }
    return finish();
}
ok('the boot image has the 0xAA55 signature', floppy.readUInt16LE(0x1fe) === 0xaa55,
    '0x' + floppy.readUInt16LE(0x1fe).toString(16));
ok('the boot sector starts with a short jump',
    floppy[0] === 0xeb && floppy[1] === 0x3c && floppy[2] === 0x90,
    [0, 1, 2].map(i => '0x' + floppy[i].toString(16)).join(' '));
ok('the volume id reads BOTPHOTAL 1.0',
    floppy.toString('ascii', 39, 53).trim() === 'BOTPHOTAL  1.0',
    JSON.stringify(floppy.toString('ascii', 39, 53)));
ok('the FAT media descriptor is 0xF8', floppy[512] === 0xf8, '0x' + floppy[512].toString(16));
ok('the second FAT matches the first', floppy.subarray(5120, 5120 + 9 * 512).equals(floppy.subarray(512, 512 + 9 * 512)));

/* the payload the installer needs */
const rootLba = pvd.readUInt32LE(156 + 2);
ok('the root directory record points somewhere plausible',
    rootLba >= 20 && rootLba < b.length / S, rootLba);

/* The floppy image in the ISO is built from the staged AUTORUN.INF and install.cmd, so it
   is not expected to equal the standalone botphotal_boot.img: that one carries its own
   README.TXT and a different .inf, and is a demonstration of the format. Comparing them
   would fail for a reason that has nothing to do with the ISO being correct. What matters
   is that the files the installer needs are in the image at all, which is checked below
   by reading the root directory rather than by matching a file from another build. */

/* Read the root directory by walking the BPB, not by assuming the geometry. The offsets
   a floppy image uses are 512-byte sectors while an ISO uses 2048-byte logical blocks,
   and hardcoding "sector 19" for the root directory is only right if the reserved-sector
   and FAT counts happen to be the expected ones. They were, but the check was one edit
   away from reading zeroes and reporting an empty floppy. */
const fbps = floppy.readUInt16LE(11);
const fspc = floppy[13];
const freserved = floppy.readUInt16LE(14);
const ffats = floppy[16];
const frootEntries = floppy.readUInt16LE(17);
const fspf = floppy.readUInt16LE(22);
const frootStart = (freserved + ffats * fspf) * fbps;
const fdataStart = frootStart + frootEntries * 32;
const ffatStart = freserved * fbps;
const fat12 = (cluster) => {
    const off = ffatStart + Math.floor((cluster * 3) / 2);
    const lo = floppy[off], hi = floppy[off + 1];
    return (cluster & 1) ? (((hi << 4) | (lo >> 4))) & 0xfff : ((((lo & 0x0f) << 8) | hi)) & 0xfff;
};
const clusterOffset = (c) => fdataStart + (c - 2) * fspc * fbps;
const readFile = (e) => {
    const size = e.readUInt32LE(28);
    let c = e.readUInt16LE(26), chunks = [], guard = 0;
    do {
        chunks.push(floppy.subarray(clusterOffset(c), clusterOffset(c) + fbps));
        c = fat12(c);
    } while (c < 0xff8 && ++guard < 64);
    return Buffer.concat(chunks).subarray(0, size);
};

const entriesOn = [];
for (let i = 0; i < frootEntries; i++) {
    const start = frootStart + i * 32;
    /* A root directory entry is 32 bytes, and the loop count comes from the header rather
     * than from how much image there is. subarray does not fail when the range runs past
     * the end — it returns what is left — so an image smaller than its own header claims
     * produced a short entry and readUInt32LE(28) then read past a 31-byte buffer:
     * ERR_BUFFER_OUT_OF_BOUNDS, thrown from a line that looks like it cannot be out of
     * bounds. Checking the range first is what turns a malformed image into a report about
     * a malformed image. */
    if (start + 32 > floppy.length) {
        ok('the boot image root directory is inside the image', false,
            'entry ' + i + ' of ' + frootEntries + ' starts at ' + start +
            ' but the image is ' + floppy.length + ' bytes');
        break;
    }
    const e = floppy.subarray(start, start + 32);
    if (e[0] === 0x00) break;
    if (e[0] === 0xE5) continue;
    const attr = e[11];
    const stem = e.toString('ascii', 0, 8).replace(/\s+$/, '');
    const ext = e.toString('ascii', 8, 11).replace(/\s+$/, '');
    const entry = {
        name: stem + (ext ? '.' + ext : ''),
        attr,
        isVol: (attr & 0x08) !== 0,
        isDir: (attr & 0x10) !== 0,
        size: e.readUInt32LE(28),
        data: null
    };
    if (!entry.isVol && !entry.isDir) entry.data = readFile(e);
    entriesOn.push(entry);
}
const names = entriesOn.map(e => e.name);
ok('the boot image has a root directory', entriesOn.length >= 2, JSON.stringify(names));
ok('the boot image carries AUTORUN.INF', names.includes('AUTORUN.INF'), JSON.stringify(names));
ok('the boot image carries INSTALL.CMD', names.includes('INSTALL.CMD'), JSON.stringify(names));
ok('the volume label is an attribute, not a file',
    entriesOn.some(e => e.isVol && e.size === 0), JSON.stringify(names));

const infEntry = entriesOn.find(e => e.name === 'AUTORUN.INF');
if (infEntry) {
    const infData = infEntry.data.toString('ascii');
    ok('the autorun inf opens install.cmd', /open\s*=\s*install\.cmd/i.test(infData),
        JSON.stringify(infData.slice(0, 60)));
    ok('the autorun inf is labelled Bot-Photal', /label\s*=\s*Bot-Photal/i.test(infData),
        JSON.stringify(infData.slice(0, 60)));
}
const cmdEntry = entriesOn.find(e => e.name === 'INSTALL.CMD');
if (cmdEntry) {
    const cmdData = cmdEntry.data.toString('ascii');
    /* The batch file is a four-line shim that calls install.ps1, not the installer
       itself, so the check is that it delegates rather than that it is long. */
    ok('the install script hands over to install.ps1',
        /install\.ps1/i.test(cmdData), JSON.stringify(cmdData.slice(0, 80)));
    ok('the install script elevates or explains itself',
        /ExecutionPolicy/i.test(cmdData) || /powershell/i.test(cmdData));
}

/* the .inf and the batch file are read above, by following the FAT chain */

finish();

/* One exit point, so a block that bails early reports the same summary as one that runs to
 * the end. Without it, an early return printed nothing and the step that ran this looked
 * silent rather than failed. */
function finish() {
    console.log('  ' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
}

// time: real 2026-12-16T04:04:05.961Z  |  warped 2026-12-16T04:04:30.218Z (+00:00:16.042)  |  5.0x  |  saved 16.042s  |  real 00:00:08.021  |  modelled 00:00:24.063  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
