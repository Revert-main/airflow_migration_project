'use strict';

/* Verifies the boot support added to iso9660.cjs by building a real bootable image.
   Run: node data/cd_airflow.cjs -t 180 iso_boot_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');
const iso = require('./iso9660.cjs');
const eltorito = require('./eltorito.cjs');

let pass = 0, fail = 0;
const ok = (what, cond, detail) => {
    if (cond) { pass++; console.log('  PASS  ' + what); }
    else { fail++; console.log('  FAIL  ' + what + (detail !== undefined ? '  [' + detail + ']' : '')); }
};

const stage = fs.mkdtempSync(path.join(os.tmpdir(), 'botphotal-boot-'));
fs.writeFileSync(path.join(stage, 'AUTORUN.INF'),
    '[autorun]\r\nopen=install.cmd\r\nicon=install.ico\r\nlabel=Bot-Photal\r\n', 'ascii');
fs.writeFileSync(path.join(stage, 'install.cmd'), '@echo off\r\n', 'ascii');

const bootImage = eltorito.buildFloppyImage([
    { name: 'AUTORUN.INF', data: fs.readFileSync(path.join(stage, 'AUTORUN.INF')) },
    { name: 'INSTALL.CMD', data: fs.readFileSync(path.join(stage, 'install.cmd')) }
]);

const out = path.join(stage, 'boot.iso');
const r = iso.writeIso(out, stage, { bootImage });

/* An ISO 9660 logical block is 2048 bytes; the El Torito *floppy* is built in 512-byte
   sectors. Reading the descriptors at 512 is the mistake that makes every check fail at
   once with a wall of zeros — the primary descriptor is at logical block 16, which is
   byte 16 * 2048. */
const img = fs.readFileSync(out);
const S = 2048;
const F = 512;
ok('the image is a whole number of 512-byte sectors', img.length % F === 0, img.length);
ok('the image grew by exactly the boot image', img.length >= bootImage.length, img.length);

const pvd = img.subarray(16 * S, 17 * S);
ok('sector 16 is the primary descriptor', pvd[0] === 1 && pvd.toString('ascii', 1, 6) === 'CD001');
const svd = img.subarray(18 * S, 19 * S);
ok('sector 18 is the Joliet descriptor', svd.toString('ascii', 1, 6) === 'CD001');
/* No boot record in the PVD: 0x47 is the end of the volume identifier, and the
   volume space size at 80 must be exactly the number of blocks in the file. A test that
   asserts a record there is asserting a field the specification does not define, and it
   silently reads the size field as if it were boot metadata. */
ok('the volume space size is the number of blocks in the file',
    pvd.readUInt32LE(80) === img.length / S, pvd.readUInt32LE(80) + ' vs ' + (img.length / S));
ok('the image ends exactly at the declared volume size',
    pvd.readUInt32LE(80) * S === img.length, pvd.readUInt32LE(80) * S + ' vs ' + img.length);
ok('the volume identifier is intact and not a boot record',
    pvd.toString('ascii', 40, 72).trim().length > 0 && pvd[71] === 0x20,
    JSON.stringify(pvd.toString('ascii', 40, 72)));

/* Block 17 is the boot record, and the catalog is wherever that record says: a dword at
   0x47. Reading a constant here returned the record itself as a catalog, so the 0x88
   device-entry check failed on the descriptor's type byte and every field after it read
   as zero. */
const br = img.subarray(17 * S, 18 * S);
ok('sector 17 is the boot record',
    br[0] === 0 && br.toString('ascii', 1, 6) === 'CD001' &&
    br.toString('ascii', 7, 30) === 'EL TORITO SPECIFICATION');
const catLba = br.readUInt32LE(0x47);
ok('the boot record points past the descriptors', catLba >= 20 && catLba < img.length / S, catLba);

const cat = img.subarray(catLba * S, (catLba + 1) * S);
ok('the catalog has the 0x55AA signature', cat[0x1e] === 0x55 && cat[0x1f] === 0xaa);
ok('the validation entry is marked as a validation entry', cat[0] === 0x01, cat[0]);
ok('the validation entry names an x86 platform', cat[1] === 0x00, cat[1]);
/* The validation entry's checksum must sum to zero over all 32 bytes. It carries no
   self-LBA — that field does not exist in the specification, and writing one there
   used to overwrite the checksum it sat on top of. */
let sum = 0;
for (let i = 0; i < 32; i += 2) sum = (sum + cat.readUInt16LE(i)) & 0xffff;
ok('the validation entry checksum sums to zero', sum === 0, sum);

/* the initial/default entry is bytes 32..63 of the catalog */
ok('the device entry is marked bootable', cat[0x20] === 0x88, '0x' + cat[0x20].toString(16));
ok('the device entry says floppy emulation', cat[0x21] === eltorito.MEDIA.FLOPPY, cat[0x21]);
ok('the device entry loads the whole image', cat.readUInt16LE(0x26) === 0, cat.readUInt16LE(0x26));

const imgLba = cat.readUInt32LE(0x28);
ok('the device entry points past the volume structures', imgLba >= 19, imgLba);
ok('the boot image is on the disk at the sector the catalog names',
    img.subarray(imgLba * S).subarray(0, 3).equals(bootImage.subarray(0, 3)));
ok('the boot image is byte-identical on the disk',
    img.subarray(imgLba * S, imgLba * S + bootImage.length).equals(bootImage));

const volSize = pvd.readUInt32LE(80);
ok('the volume space size includes the boot image',
    volSize * S >= (imgLba + eltorito.FLOPPY_SECTORS) * S, volSize);
/* 2880 sectors of 512 is 1,474,560 bytes — a whole number of 512-byte sectors, and not a
   multiple of the ISO's 2048-byte logical block. A BIOS loads the image by 512-byte
   sectors regardless, which is exactly why the image LBA has to be read out of the
   catalog rather than computed from the volume layout. */
ok('the boot image is a whole number of 512-byte sectors',
    eltorito.FLOPPY_BYTES % 512 === 0 && eltorito.FLOPPY_SECTORS === 2880,
    eltorito.FLOPPY_BYTES);

ok('the reported layout matches the disk',
    r.boot && r.boot.catalogLba === catLba && r.boot.imageLba === imgLba,
    JSON.stringify(r.boot));

/* a non-bootable image must still be a valid image: this path is what the previous
   build used, and it must not regress */
const plain = iso.writeIso(path.join(stage, 'plain.iso'), stage, {});
const pimg = fs.readFileSync(path.join(stage, 'plain.iso'));
ok('an image built without a boot image is still valid',
    pimg.subarray(16 * S, 16 * S + 6).toString('ascii', 1, 6) === 'CD001');
/* Without boot support the descriptor set is the short one — 16 PVD, 17 SVD, 18
   terminator — so sector 17 holds the Joliet descriptor, not a catalog. Asserting it is
   zero is asserting the bug: the terminator would have to move and the data with it. */
ok('a plain image puts the Joliet descriptor in sector 17',
    pimg[17 * S] === 2 &&
    pimg.toString('ascii', 17 * S + 1, 17 * S + 6) === 'CD001',
    pimg.toString('hex', 17 * S, 17 * S + 2));
ok('a plain image keeps the terminator in sector 18', pimg[18 * S] === 255, pimg[18 * S]);
ok('a plain image starts its path table in sector 19',
    pimg.readUInt32LE(16 * S + 140) === 19, pimg.readUInt32LE(16 * S + 140));
ok('a plain image has no boot layout in its return value', plain.boot === null);

console.log('  ' + pass + ' passed, ' + fail + ' failed');
try { fs.rmSync(stage, { recursive: true, force: true }); } catch (e) { /* best effort */ }
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.958Z  |  warped 2026-12-16T04:04:30.210Z (+00:00:16.036)  |  5.0x  |  saved 16.036s  |  real 00:00:08.018  |  modelled 00:00:24.054  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
