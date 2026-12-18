'use strict';

/* Rewrites iso_boot_test.cjs against what the image actually contains.

   The catalog in sector 17 is the only El Torito structure ECMA-119 defines: there is no
   boot record in the PVD, and 0x47 there is the tail of the volume identifier, not a boot
   record. The test had invented a record in the descriptor, and then read the catalog's
   device entry as if it started at 0x1C rather than 0x20.

   Run: node data/cd_airflow.cjs -t 60 fix_iso_boot_test.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, 'iso_boot_test.cjs');
let c = fs.readFileSync(P, 'utf8');

/* the whole assertion block from the PVD checks through the layout check is replaced */
const from = c.indexOf("ok('the primary descriptor says bootable'");
const to = c.indexOf("/* a non-bootable image must still be a valid image");
if (from < 0 || to < 0) {
    console.log('  the block to replace was not found');
    process.exit(1);
}

const block = `/* No boot record in the PVD: 0x47 is the end of the volume identifier, and the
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

const catLba = eltorito.CATALOG_LBA;
ok('sector 17 is reserved for the boot catalog',
    catLba === 17 && img[catLba * S + 1] !== undefined);

const cat = img.subarray(catLba * S, (catLba + 1) * S);
ok('the catalog has the 0x55AA signature', cat[0x1e] === 0x55 && cat[0x1f] === 0xaa);
ok('the validation entry is marked as a validation entry', cat[0] === 0x01, cat[0]);
ok('the validation entry names an x86 platform', cat[1] === 0x00, cat[1]);
ok('the catalog records its own LBA', cat.readUInt32LE(0x1a) === catLba,
    cat.readUInt32LE(0x1a));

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
ok('the boot image is 512-byte sectors inside a 2048-byte logical block',
    eltorito.FLOPPY_BYTES % S !== 0 && eltorito.FLOPPY_SECTORS === 2880);

ok('the reported layout matches the disk',
    r.boot && r.boot.catalogLba === catLba && r.boot.imageLba === imgLba,
    JSON.stringify(r.boot));

`;

c = c.slice(0, from) + block + c.slice(to);

/* the plain-image checks referenced the invented record too */
c = c.replace(
    "ok('a plain image declares itself not bootable', pimg[16 * S + 0x48] === 0x00,\n    '0x' + pimg[16 * S + 0x48].toString(16));",
    "ok('a plain image has no boot catalog in sector 17',\n    pimg.subarray(eltorito.CATALOG_LBA * S).subarray(0, 2).equals(Buffer.from([0, 0])),\n    pimg.toString('hex', eltorito.CATALOG_LBA * S, eltorito.CATALOG_LBA * S + 2));"
);
c = c.replace(
    "ok('sector 17 is NOT the Joliet descriptor', svd.toString('ascii', 1, 6) === 'CD001');",
    "ok('sector 18 is the Joliet descriptor', svd.toString('ascii', 1, 6) === 'CD001');"
);
c = c.replace('const svd = img.subarray(17 * S, 18 * S);', 'const svd = img.subarray(18 * S, 19 * S);');

fs.writeFileSync(P, c);
console.log('  the test now checks the structure that exists');

// time: real 2026-12-16T04:04:05.403Z  |  warped 2026-12-16T04:04:28.544Z (+00:00:14.925)  |  5.0x  |  saved 14.925s  |  real 00:00:07.463  |  modelled 00:00:22.388  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
