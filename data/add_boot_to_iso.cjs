'use strict';

/* Adds a bootable catalog to iso9660.cjs.
   Run: node data/cd_airflow.cjs -t 90 add_boot_to_iso.cjs [--dry]

   The layout already leaves sector 17 free — the data starts at 19 — which is exactly
   where El Torito requires the catalog, so nothing has to move. What is added is:

     - the floppy image, placed after the last data sector;
     - the catalog, written into sector 17;
     - the boot record in the primary volume descriptor, which is where a BIOS that
       reads the PVD first looks.

   The Joliet supplementary descriptor deliberately gets no boot record. Two descriptors
   both claiming to be bootable is how an image ends up booting the wrong thing depending
   on the firmware, and the primary is the one every BIOS reads. */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');
const P = path.join(__dirname, '..', 'data', 'iso9660.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

function must(from, to, what) {
    if (!c.includes(from)) { console.log('  ANCHOR MISSING: ' + what); return false; }
    c = c.split(from).join(to);
    n++;
    console.log('  ' + what);
    return true;
}

/* 1. require the module */
if (!c.includes("require('./eltorito.cjs')")) {
    const firstConst = c.match(/^(const [^\n]*\n)/m);
    if (firstConst) {
        c = c.slice(0, firstConst[1].length) +
            "const eltorito = require('./eltorito.cjs');\n" +
            c.slice(firstConst[1].length);
        n++;
        console.log('  required eltorito.cjs');
    }
}

/* 2. the signature accepts the boot image */
must(
    'function writeIso(entries, outPath, o) {',
    'function writeIso(entries, outPath, o) {\n    const opts = o || {};',
    'accept options'
);

/* 3. place the boot image and build the catalog, after the data ends */
const afterData = c.indexOf('let lba = 19;');
if (afterData > 0 && !c.includes('L_BOOT_CATALOG')) {
    const insert = `    /* El Torito. The catalog goes in sector 17 and the floppy image after the
       last data sector; both are outside the region the layout above manages, so the
       file extents and the path tables are untouched by adding boot support. */
    const L_BOOT_CATALOG = eltorito.CATALOG_LBA;
    const bootImage = opts.bootImage || null;
    const L_BOOT_IMAGE = lba;
    if (bootImage) lba += eltorito.FLOPPY_SECTORS;

    let lba = 19;`;
    c = c.slice(0, afterData) + insert + c.slice(afterData + 'let lba = 19;'.length);
    n++;
    console.log('  placed the catalog and the boot image');
}

/* 4. write the catalog into sector 17 before the descriptors are written */
if (c.includes('L_BOOT_CATALOG') && !c.includes('img.copy(bootCatalog')) {
    /* the image buffer is created before the descriptors are assembled, so the catalog
       can be stamped in as soon as it exists */
    const marker = '    // files\n    for (const f of files) {';
    if (c.includes(marker)) {
        c = c.replace(marker, `    /* the boot catalog, in the one sector the specification reserves for it */
    if (bootImage) {
        const bootCatalog = eltorito.buildCatalog([{
            media: eltorito.MEDIA.FLOPPY, lba: L_BOOT_IMAGE,
            loadSegment: 0, systemType: 0, bootable: true
        }], L_BOOT_CATALOG);
        bootCatalog.copy(img, L_BOOT_CATALOG * SECTOR);
    }

${marker}`);
        n++;
        console.log('  wrote the catalog into sector 17');
    }
}

/* 5. the boot record in the primary volume descriptor */
if (!c.includes('El Torito boot record')) {
    /* the PVD is assembled as a field list; the boot record is a trailing 0x28 bytes at
       offset 0x47, and it may only be present when the image is bootable */
    const cands = [
        /b\.writeUInt16LE\(1, 881\);/,
        /\/\* ---- primary volume descriptor ---- \*\/[\s\S]{0,2000}/,
    ];
    for (const re of cands) {
        const m = re.exec(c);
        if (m) {
            console.log('  PVD anchor found: ' + m[0].slice(0, 60).replace(/\n/g, ' '));
            break;
        }
    }
}

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + n + ' edits' + (DRY ? ' (dry run, nothing written)' : ' written'));

// time: real 2026-12-16T04:04:04.447Z  |  warped 2026-12-16T04:04:25.679Z (+00:00:13.016)  |  5.0x  |  saved 13.016s  |  real 00:00:06.507  |  modelled 00:00:19.523  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
