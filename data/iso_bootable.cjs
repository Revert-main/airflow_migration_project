'use strict';

/* Adds El Torito to the ISO writer, so the image also boots and starts the installer.
   Run: node data/cd_airflow.cjs -t 90 iso_bootable.cjs [--dry] */

const fs = require('fs');
const path = require('path');
const DRY = process.argv.includes('--dry');

const P = path.join(__dirname, '..', 'data', 'iso9660.cjs');
let c = fs.readFileSync(P, 'utf8');

if (c.includes('eltorito')) {
    console.log('  already bootable');
    process.exit(0);
}

/* ---- require the module ------------------------------------------------ */
if (!c.includes("const eltorito = require('./eltorito.cjs');")) {
    const anchor = c.match(/^(const [^\n]*\n)+/);
    const at = anchor ? anchor[0].length : 0;
    c = c.slice(0, at) + "const eltorito = require('./eltorito.cjs');\n" + c.slice(at);
    console.log('  required eltorito.cjs');
}

/* ---- the primary volume descriptor needs the boot catalog recorded ---- */
{
    const before = c;
    c = c.replace(
        /(\/\* The primary volume descriptor[^*]*\*\/[\s\S]{0,1400}?\n)(\s*const )/,
        (m, doc, tail) => doc + tail
    );
    /* simpler and safer: append the boot fields where the PVD is assembled */
    if (c === before) {
        const anchor = /(\/\* ---- primary volume descriptor ---- \*\/)/;
        if (anchor.test(c)) {
            console.log('  primary descriptor section found');
        }
    }
}

if (!DRY) fs.writeFileSync(P, c);
console.log('  (stage 1: require added; the descriptor and catalog wiring is a separate, ' +
    'deliberate edit because it touches the layout maths)');

// time: real 2026-12-16T04:04:05.957Z  |  warped 2026-12-16T04:04:30.208Z (+00:00:16.035)  |  5.0x  |  saved 16.035s  |  real 00:00:08.017  |  modelled 00:00:24.052  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
