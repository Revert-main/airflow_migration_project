'use strict';

/* Rebuilds a file from the knowledge index by stitching its overlapping chunks back
   together. Chunks were cut with a 2-line overlap and carry their original line
   numbers, so the reconstruction is exact rather than approximate: lines already
   present from the previous chunk are dropped, and the rest are placed by number.

   node data/wt_recover_file.cjs <path-relative-to-a-source> <out-file>
   Prints what it could not recover, because a silently short file is worse than a
   short file that says so. */

const path = require('path');
const fs = require('fs');
const knowledge = require('../chocolate_server/whatisthis/knowledge.cjs');

const INDEX_DIR = process.env.WT_INDEX_DIR || path.join(__dirname, '..', 'infinity_memory', 'wt_index');
const target = process.argv[2];
const out = process.argv[3];

if (!target || !out) {
    console.error('usage: node wt_recover_file.cjs <rel-path> <out-file>');
    process.exit(2);
}

const loaded = knowledge.load(INDEX_DIR);
if (!loaded) { console.error('no index at ' + INDEX_DIR); process.exit(2); }

const chunks = loaded.state.docList
    .filter(d => d.p === target)
    .sort((a, b) => a.f - b.f);

if (!chunks.length) {
    console.error('no chunks recorded for ' + target);
    process.exit(1);
}

const lines = [];
let holes = 0;
let lastLine = 0;
for (const c of chunks) {
    const body = c.x.split('\n');
    for (let i = 0; i < body.length; i++) {
        const lineNo = c.f + i;
        if (lineNo <= lastLine) continue;                 // overlap with the previous chunk
        if (lineNo > lastLine + 1) holes += (lineNo - lastLine - 1);
        lines[lineNo - 1] = body[i];
        lastLine = lineNo;
    }
}
while (lines.length && lines[lines.length - 1] === undefined) lines.pop();

const text = lines.map(l => (l === undefined ? '' : l)).join('\n');
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, text, 'utf8');

console.log('recovered ' + target + ' -> ' + out);
console.log('  chunks used : ' + chunks.length);
console.log('  lines       : ' + lines.length + ' (last recorded line ' + lastLine + ')');
console.log('  characters  : ' + text.length);
console.log('  gaps        : ' + holes);

// time: real 2026-12-16T04:04:06.616Z  |  warped 2026-12-16T04:04:32.183Z (+00:00:17.352)  |  5.0x  |  saved 17.352s  |  real 00:00:08.676  |  modelled 00:00:26.028  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
