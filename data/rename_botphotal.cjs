'use strict';

/* Renames the assistant from "whatisthis" to "Bot-Photal" across the module, the page, the
   client and the docs — but NOT the file paths, the service name, the data directories or
   the route prefix.

   That split is the whole point and it is why this is a script rather than a find-replace.
   The user asked for the bot to be called Bot-Photal. The things that must keep their names
   are the things the machine depends on:

     /api/wt/*            an API prefix other code calls
     F:\ProgramData\whatisthis\wt_index   an installed data directory with an index in it
     the whatisthis service and folder    what the installer registers
     module file names                    what the ISO payload and the imports use
     pages/whatisthis.html                the portal home page, a different file entirely

   Renaming any of those would break an installed copy for no benefit. So only user-facing
   text changes: titles, labels, what the bot calls itself, and the identity block.

   Run: node data/rename_botphotal.cjs [--dry] */

const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const MOD = path.join(ROOT, 'chocolate_server', 'whatisthis');
const DRY = process.argv.includes('--dry');

/* Ordered, and the first match wins, so the longer forms are replaced before the plain
   word. "whatisthis" on its own would otherwise turn "whatisthis.config.json" into
   "botphotal.config.json" and the installer would stop finding the file it just wrote. */
const RULES = [
    /* the long form used in prompts and UI copy first */
    { from: 'You are whatisthis, the assistant for this machine.', to: 'You are Bot-Photal, the assistant for this machine.' },
    { from: 'You are whatisthis,', to: 'You are Bot-Photal,' },
    { from: 'whatisthis.js', to: 'whatisthis.js' },              /* a file name: never touched */
    { from: 'whatisthis-launcher.js', to: 'whatisthis-launcher.js' },
    { from: 'wt-assistant.html', to: 'wt-assistant.html' },
    { from: 'whatisthis.config.json', to: 'whatisthis.config.json' },
    { from: 'whatisthis.iso', to: 'whatisthis.iso' },

    /* user-facing prose */
    { from: 'name: \'whatisthis\'', to: 'name: \'Bot-Photal\'' },
    { from: 'WHATISTHIS', to: 'BOTPHOTAL' },                          /* the ledger tag */
    { from: 'whatisthis — the machine\'s own assistant', to: 'Bot-Photal — this machine\'s own assistant' },
    { from: '> whatisthis', to: '> Bot-Photal' },
    { from: '===\n> Bot-Photal', to: '===\n> Bot-Photal' },
    { from: 'name: "whatisthis"', to: 'name: "Bot-Photal"' },
    { from: "name: 'whatisthis'", to: "name: 'Bot-Photal'" },
    { from: '<span class="who">whatisthis</span>', to: '<span class="who">Bot-Photal</span>' },
    { from: '>whatisthis<', to: '>Bot-Photal<' },
    { from: '> whatisthis<', to: '> Bot-Photal<' },
    { from: '`whatisthis`', to: '`Bot-Photal`' },
    { from: '"whatisthis"', to: '"Bot-Photal"' }
];

/* The identity block in registry.cjs is the one place the name is a *value* rather than
   prose, so it is edited structurally instead of by string replacement. */
function patchIdentity(file) {
    const p = path.join(MOD, file);
    let c = fs.readFileSync(p, 'utf8');
    const before = c;
    c = c.replace("name: 'whatisthis',", "name: 'Bot-Photal',");
    c = c.replace("kind: 'local assistant for this machine',", "kind: 'local assistant for this machine (Bot-Photal)',");
    c = c.replace("superseded: { name: 'whoisthis', note: 'the previous assistant, still on disk, still indexed' }",
        "superseded: { name: 'whoisthis', note: 'the assistant before Bot-Photal; still on disk, still indexed' }");
    if (c === before) return { file, changed: false, hits: 0 };
    if (!DRY) fs.writeFileSync(p, c);
    return { file, changed: true, hits: 1 };
}

const TARGETS = [
    path.join(MOD, 'answer.cjs'),
    path.join(MOD, 'index.cjs'),
    path.join(MOD, 'standalone.cjs'),
    path.join(MOD, 'registry.cjs'),
    path.join(MOD, 'knowledge.cjs'),
    path.join(MOD, 'brain.cjs'),
    path.join(MOD, 'memory.cjs'),
    path.join(MOD, 'sources.cjs'),
    path.join(MOD, 'write_config.cjs'),
    path.join(MOD, 'build_index.cjs'),
    path.join(MOD, 'whatisthis.js'),
    path.join(MOD, 'launcher.js'),
    path.join(MOD, 'pages', 'wt-assistant.html'),
    path.join(ROOT, 'data', 'build_iso.ps1'),
    path.join(ROOT, 'RUNBOOK.md'),
    path.join(ROOT, 'AGENTS.md')
];

console.log(DRY ? 'would change:' : 'changing:');
let filesChanged = 0, rulesHit = 0;

for (const f of TARGETS) {
    if (!fs.existsSync(f)) { console.log('  skip (missing) ' + path.relative(ROOT, f)); continue; }
    let c = fs.readFileSync(f, 'utf8');
    const before = c;
    let hits = 0;
    for (const r of RULES) {
        if (r.from === r.to) continue;              /* an explicit "do not touch" guard */
        if (c.includes(r.from)) {
            const parts = c.split(r.from);
            hits += parts.length - 1;
            c = parts.join(r.to);
        }
    }
    if (c !== before) {
        if (!DRY) fs.writeFileSync(f, c);
        filesChanged++;
        rulesHit += hits;
        console.log('  ' + path.relative(ROOT, f).padEnd(46) + hits + ' replacement(s)');
    }
}

const idRes = patchIdentity('registry.cjs');
if (idRes.changed) { filesChanged++; console.log('  ' + path.relative(ROOT, path.join(MOD, 'registry.cjs')) + ' (identity block)'); }

console.log('');
console.log('  files changed : ' + filesChanged);
console.log('  replacements  : ' + rulesHit);
console.log('');
console.log('  deliberately NOT renamed, because the machine depends on them:');
for (const n of ['/api/wt/*', 'F:\\ProgramData\\whatisthis\\', 'the whatisthis service and folder',
    'the whatisthis module folder', 'pages/whatisthis.html (the portal home)', 'the ISO file name']) {
    console.log('    - ' + n);
}
console.log('');
console.log('  the launcher file is still called whatisthis-launcher.js and the page');
console.log('  wt-assistant.html: the bot has a new name, its files keep theirs.');

// time: real 2026-12-16T04:04:06.089Z  |  warped 2026-12-16T04:04:30.603Z (+00:00:16.299)  |  5.0x  |  saved 16.299s  |  real 00:00:08.149  |  modelled 00:00:24.448  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
