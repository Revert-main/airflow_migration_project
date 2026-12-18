'use strict';

/* Dumps the auto-detected sources as an editable config file.
   node write_config.cjs <index-dir> [user-home]
   -> <index-dir>\whatisthis.config.json

   Why this exists: the installer's job is to hand the service a config with real
   paths, because the service runs as LocalSystem and `os.homedir()` there is the
   system profile, not the person who installed. But hardcoding the list in the
   installer meant the installed copy indexed 6 layers while the dev copy indexed 12 —
   every project on the box was silently missing from the product. Generating the file
   from the same code the dev portal uses keeps the two identical by construction, and
   the user can still edit it afterwards; nothing re-derives it. */

const path = require('path');
const fs = require('fs');
const os = require('os');

const dir = path.resolve(process.argv[2] || path.join(os.homedir(), '.whatisthis', 'wt_index'));
const home = process.argv[3] ? path.resolve(process.argv[3]) : os.homedir();

/* sources.cjs resolves the project root from os.homedir() unless told otherwise, so
   point it at the installing user rather than at whoever happens to run this. */
process.env.WT_PROJECT_ROOT = home;
const sources = require('./sources.cjs');

const out = [];
for (const s of sources) {
    const entry = { id: s.id, label: s.label, root: s.root };
    if (s.maxDepth !== undefined) entry.maxDepth = s.maxDepth;
    if (s.onlyTop) entry.onlyTop = true;
    if (s.onlyExt) entry.onlyExt = s.onlyExt;
    out.push(entry);
}

const cfg = {
    '//': 'whatisthis reads these folders and answers questions about them. Edit this file and press reindex on /assistant to change what is read; delete a source to stop indexing it. This file was written by the installer from the folders found on this machine.',
    /* The service runs as LocalSystem, whose home directory is the system profile, not
       the person who installed this. Without this line the assistant would look for the
       user's skills under C:\Windows\system32\config\systemprofile and find none — the
       sources below have absolute paths and worked, so only the skills went missing. */
    userHome: home,
    sources: out
};

fs.mkdirSync(dir, { recursive: true });
const file = path.join(dir, 'whatisthis.config.json');
fs.writeFileSync(file, JSON.stringify(cfg, null, 2) + '\n', 'utf8');

const present = out.filter((s) => fs.existsSync(s.root));
const missing = out.filter((s) => !fs.existsSync(s.root));
console.log('  wrote ' + out.length + ' sources to ' + file);
for (const s of present) console.log('    ok   ' + s.id.padEnd(26) + s.root);
for (const s of missing) console.log('    MISS ' + s.id.padEnd(26) + s.root);
if (missing.length) {
    console.log('    ' + missing.length + ' layer(s) are not on this machine; they stay listed so it is visible rather than silently absent.');
}

// time: real 2026-12-16T04:04:04.438Z  |  warped 2026-12-16T04:04:25.650Z (+00:00:12.996)  |  5.0x  |  saved 12.996s  |  real 00:00:06.498  |  modelled 00:00:19.494  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
