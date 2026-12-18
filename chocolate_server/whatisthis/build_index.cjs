'use strict';

/* Builds the knowledge index once, from the command line.
   node build_index.cjs <index-dir> [project-root]

   The installer runs this before registering the service so the first question does not
   pay for a cold build. It is also the way to rebuild by hand, and to see exactly what
   was indexed and what was left out. */

const path = require('path');
const fs = require('fs');
const knowledge = require('./knowledge.cjs');

const dir = path.resolve(process.argv[2] || path.join(process.cwd(), 'wt_index'));
const projectRoot = process.argv[3] || process.env.WT_PROJECT_ROOT || '';
if (projectRoot) process.env.WT_PROJECT_ROOT = path.resolve(projectRoot);

/* sources.cjs reads WT_PROJECT_ROOT when it is first required, so set it above. */
const sources = require('./sources.cjs');

const t0 = Date.now();
console.log('whatisthis: building the knowledge index');
console.log('  target : ' + dir);
console.log('  sources:');

let configured = null;
try {
    const raw = fs.readFileSync(path.join(dir, 'whatisthis.config.json'), 'utf8');
    try {
        configured = JSON.parse(raw);
    } catch (e) {
        /* Falling back to auto-detection here would build a plausible index from the
           wrong folders and report success, which is worse than refusing. */
        console.error('  ERROR: ' + path.join(dir, 'whatisthis.config.json') + ' is not valid JSON — ' + e.message);
        process.exit(1);
    }
    if (Array.isArray(configured.sources) && configured.sources.length) {
        sources.length = 0;
        for (const s of configured.sources) {
            sources.push({
                id: String(s.id), label: String(s.label || s.id), root: path.resolve(String(s.root)),
                maxDepth: s.maxDepth, onlyTop: !!s.onlyTop, onlyExt: s.onlyExt
            });
        }
        console.log('    (from whatisthis.config.json: ' + sources.length + ' sources)');
    }
} catch (e) {
    if (e && e.code === 'ENOENT') { /* no config: auto-detect */ }
    else { console.error('  ERROR reading the config: ' + e.message); process.exit(1); }
}

let missing = 0;
for (const s of sources) {
    const ok = fs.existsSync(s.root);
    if (!ok) missing++;
    console.log('    ' + (ok ? 'ok   ' : 'MISS ') + s.id.padEnd(10) + s.label.padEnd(24) + s.root);
}

const built = knowledge.build(sources, {});
built.manifest.fingerprint = knowledge.fingerprint(sources);
const saved = knowledge.save(dir, built);

console.log('');
console.log('  chunks     : ' + built.manifest.docCount);
console.log('  text       : ' + (built.manifest.sourceBytes / 1024 / 1024).toFixed(2) + ' MB');
console.log('  terms      : ' + saved.postings);
console.log('  took       : ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');
const skipped = Object.entries(built.manifest.skipped).sort((a, b) => b[1] - a[1]);
if (skipped.length) {
    console.log('  skipped    :');
    for (const [why, n] of skipped) console.log('      ' + String(n).padStart(6) + '  ' + why);
}
if (missing) {
    console.log('');
    console.log('  ' + missing + ' source(s) are not on this machine — that is reported, not hidden.');
    console.log('  Fix it in ' + path.join(dir, 'whatisthis.config.json'));
}
console.log('');
console.log('  done -> ' + saved.dir);

// time: real 2026-12-16T04:04:03.224Z  |  warped 2026-12-16T04:04:22.009Z (+00:00:10.569)  |  5.0x  |  saved 10.569s  |  real 00:00:05.284  |  modelled 00:00:15.853  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
