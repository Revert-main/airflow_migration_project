'use strict';

/* Wires the boot image into build_iso.ps1 and makes the two agree about the payload.
   Run: node data/cd_airflow.cjs -t 90 wire_boot_to_build.cjs [--dry] */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');
const P = path.join(__dirname, 'build_iso.ps1');
let c = fs.readFileSync(P, 'utf8');
let n = 0;

const must = (from, to, what) => {
    if (c.includes(from) && c.includes(to)) { console.log('  already: ' + what); return; }
    if (!c.includes(from)) { console.log('  ANCHOR MISSING: ' + what); return; }
    c = c.replace(from, to);
    n++; console.log('  ' + what);
};

/* the build now asks for a boot image, and the writer receives it */
must(
    "const { writeIso } = require('$(($Project -replace '\\\\','/'))/data/iso9660.cjs');\n" +
    "const r = writeIso(process.env.WT_ISO_OUT, process.env.WT_STAGE, { label: 'BOTPHOTAL' });\n" +
    "console.log(JSON.stringify(r));",

    "const { writeIso } = require('$(($Project -replace '\\\\','/'))/data/iso9660.cjs');\n" +
    "const eltorito = require('$(($Project -replace '\\\\','/'))/data/eltorito.cjs');\n" +
    "const fs = require('fs');\n" +
    "const path = require('path');\n" +
    "\n" +
    "/* Build the boot image from the same files the ISO carries. install.cmd is already\n" +
    "   staged, so the floppy's job is only to find the CD and hand over to it. */\n" +
    "const stage = process.env.WT_STAGE;\n" +
    "const readIf = (rel) => {\n" +
    "  const p = path.join(stage, rel);\n" +
    "  return fs.existsSync(p) ? fs.readFileSync(p) : Buffer.alloc(0);\n" +
    "};\n" +
    "const inf = fs.readFileSync(path.join(stage, 'AUTORUN.INF'));\n" +
    "const cmd = readIf('install.cmd');\n" +
    "const bootImage = eltorito.buildFloppyImage([\n" +
    "  { name: 'AUTORUN.INF', data: inf },\n" +
    "  { name: 'INSTALL.CMD', data: cmd }\n" +
    "]);\n" +
    "\n" +
    "const r = writeIso(process.env.WT_ISO_OUT, stage, { label: 'BOTPHOTAL', bootImage });\n" +
    "console.log(JSON.stringify(r));",

    'the build passes a boot image to the writer'
);

/* report the boot layout, so a build log says whether the image is bootable */
must(
    "Say ('  ไฟล์ใน ISO : ' + $result.files + '   โฟลเดอร์ : ' + $result.dirs) 'DarkGray'",
    "Say ('  ไฟล์ใน ISO : ' + $result.files + '   โฟลเดอร์ : ' + $result.dirs) 'DarkGray'\n" +
    "if ($result.boot) {\n" +
    "  Say ('  bootable   : catalog LBA ' + $result.boot.catalogLba + '   image LBA ' + $result.boot.imageLba) 'Green'\n" +
    "} else {\n" +
    "  Say '  bootable   : no' 'Yellow'\n" +
    "}",
    'the build log reports the boot layout'
);

if (!DRY) fs.writeFileSync(P, c);
console.log('  ' + n + ' edits' + (DRY ? ' (dry run)' : ' written'));

// time: real 2026-12-16T04:04:06.609Z  |  warped 2026-12-16T04:04:32.164Z (+00:00:17.339)  |  5.0x  |  saved 17.339s  |  real 00:00:08.669  |  modelled 00:00:26.008  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
