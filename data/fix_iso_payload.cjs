'use strict';

/* Adds the three modules the service now requires but the ISO payload never listed.
   Run: node data/cd_airflow.cjs -t 60 fix_iso_payload.cjs */

const fs = require('fs');
const path = require('path');
const P = path.join(__dirname, '..', 'data', 'build_iso.ps1');
let b = fs.readFileSync(P, 'utf8');
let n = 0;

/* the server-side modules */
const modLine = "foreach ($f in @('standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs', 'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs')) {";
if (b.includes(modLine)) {
    b = b.replace(modLine,
        "foreach ($f in @('standalone.cjs', 'index.cjs', 'knowledge.cjs', 'sources.cjs', 'brain.cjs', 'answer.cjs', 'build_index.cjs', 'write_config.cjs', 'memory.cjs', 'registry.cjs', 'websearch.cjs', 'studio.cjs')) {");
    n++;
    console.log('  added websearch.cjs and studio.cjs to the module list');
} else {
    console.log('  module line not found — check the list by hand');
}

/* the client the studio panel loads */
const clientLine = "Copy-Item (Join-Path $Mod 'launcher.js') (Join-Path $app 'whatisthis\\launcher.js') -Force";
if (b.includes(clientLine) && !b.includes("'studio.js'")) {
    b = b.replace(clientLine, clientLine +
        "\nCopy-Item (Join-Path $Mod 'studio.js') (Join-Path $app 'whatisthis\\studio.js') -Force");
    n++;
    console.log('  added studio.js to the client copies');
} else {
    console.log('  studio.js already copied, or the anchor moved');
}

fs.writeFileSync(P, b);
console.log('  ' + n + ' changes written');

/* and check it took */
const after = fs.readFileSync(P, 'utf8');
for (const f of ['websearch.cjs', 'studio.cjs', 'studio.js']) {
    console.log('  ' + (after.includes("'" + f + "'") ? 'ok   ' : 'MISS ') + f);
}

// time: real 2026-12-16T04:04:05.404Z  |  warped 2026-12-16T04:04:28.548Z (+00:00:14.928)  |  5.0x  |  saved 14.928s  |  real 00:00:07.464  |  modelled 00:00:22.392  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
