'use strict';

/* Finishes the boot support in iso9660.cjs: the options parameter, and the El Torito
   boot record in the primary volume descriptor.
   Run: node data/cd_airflow.cjs -t 90 add_boot_record.cjs [--dry] */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');
const P = path.join(__dirname, '..', 'data', 'iso9660.cjs');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const has = (s) => c.includes(s);

/* ---- 1. the writer takes an options object ---- */
if (!has('const opts = o || {};')) {
    const from = 'function writeIso(entries, outPath, opts) {';
    const alt = 'function writeIso(entries, outPath, o) {';
    if (has(from)) {
        c = c.replace(from, 'function writeIso(entries, outPath, opts) {');
        n++; console.log('  named the parameter opts');
    } else if (has(alt)) {
        c = c.replace(alt, 'function writeIso(entries, outPath, opts) {');
        n++; console.log('  renamed the parameter to opts');
    } else {
        console.log('  the writer signature was not found');
    }
}

/* ---- 2. the boot record in the PVD ---- */
if (!has('El Torito boot record')) {
    const from = "    pvd[881] = 1;                                            // file structure version";
    if (has(from)) {
        const to = `    /* El Torito boot record: 0x28 bytes at offset 0x47, and only present when the
       image is bootable. A BIOS reads the primary descriptor first and looks here before
       it ever looks at sector 17, so the record has to agree with the catalog on disk —
       five bytes of "0x88" here and a catalog full of "0x00" is an image that boots to
       nothing and reports nothing wrong. */
    if (bootImage) {
        const rec = Buffer.alloc(0x28, 0);
        rec[0] = 0x00;                              // 0: not a system area
        rec[1] = 0x88;                              // 1: this image is bootable
        rec[2] = eltorito.MEDIA.FLOPPY;             // 2: floppy emulation
        rec[3] = 0x00;                              // 3: reserved
        rec.writeUInt16LE(1, 4);                    // 4: load segment count
        rec[6] = 0x00;                              // 6: system type
        rec[7] = 0x00;                              // 7: unused
        rec.writeUInt16LE(0, 8);                    // 8: sector count, 0 = all
        rec.writeUInt16LE(1, 10);                   // 10: load RBA count
        rec.writeUInt32LE(L_BOOT_CATALOG, 12);       // 12: load RBA (0 is valid, so +1)
        rec.write('MSWIN5.0', 0x28 - 0x0B, 0x08);   // identifier
        rec.copy(pvd, 0x47);
    }

    pvd[881] = 1;                                            // file structure version`;
        c = c.replace(from, to);
        n++;
        console.log('  added the El Torito boot record to the primary descriptor');
    } else {
        console.log('  the file-structure-version anchor was not found');
    }
}

/* ---- 3. expose the layout so the caller can check it ---- */
if (!has('boot: bootImage')) {
    const from = '    return {\n        out: outPath,';
    if (has(from)) {
        c = c.replace(from,
            '    return {\n        out: outPath,\n' +
            '        boot: bootImage ? { catalogLba: L_BOOT_CATALOG, imageLba: L_BOOT_IMAGE, ' +
            'imageBytes: eltorito.FLOPPY_BYTES } : null,');
        n++;
        console.log('  the return value now reports the boot layout');
    } else {
        console.log('  the return-value anchor was not found');
    }
}

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + n + ' edits' + (DRY ? ' (dry run)' : ' written'));

// time: real 2026-12-16T04:04:04.447Z  |  warped 2026-12-16T04:04:25.676Z (+00:00:13.013)  |  5.0x  |  saved 13.013s  |  real 00:00:06.507  |  modelled 00:00:19.520  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
