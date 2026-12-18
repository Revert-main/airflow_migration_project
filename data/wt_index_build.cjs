'use strict';

/* Builds (or rebuilds) the whatisthis knowledge index from the command line, so the
   index can be checked without going through the web UI:
     node data/wt_index_build.cjs            report + build
     node data/wt_index_build.cjs --check    report only, never write
   Prints what was indexed and, just as importantly, what was skipped and why. */

const path = require('path');
const fs = require('fs');
const knowledge = require('../chocolate_server/whatisthis/knowledge.cjs');
const sources = require('../chocolate_server/whatisthis/sources.cjs');

const CHECK = process.argv.includes('--check');
const OUT = process.env.WT_INDEX_DIR ||
    path.join(__dirname, '..', 'infinity_memory', 'wt_index');

(async () => {
    const t0 = Date.now();
    console.log('sources:');
    for (const s of sources) {
        const ok = fs.existsSync(s.root);
        console.log('  ' + (ok ? 'ok   ' : 'MISS ') + s.id.padEnd(10) + s.label.padEnd(22) + s.root);
    }

    const fp = knowledge.fingerprint(sources);
    console.log('\nfingerprint ' + fp.slice(0, 12) + '  (change this and it rebuilds)');

    const built = knowledge.build(sources, {});
    const m = built.manifest;

    console.log('\nindexed');
    console.log('  chunks : ' + m.docCount);
    console.log('  text   : ' + (m.sourceBytes / 1024 / 1024).toFixed(2) + ' MB');

    const bySource = {};
    for (const d of built.docs) bySource[d.s] = (bySource[d.s] || 0) + 1;
    console.log('  by source:');
    for (const s of sources) {
        console.log('    ' + String(bySource[s.id] || 0).padStart(6) + '  ' + s.id + '  ' + s.label);
    }

    const skipped = Object.entries(m.skipped).sort((a, b) => b[1] - a[1]);
    if (skipped.length) {
        console.log('\nskipped');
        for (const [why, n] of skipped) console.log('  ' + String(n).padStart(7) + '  ' + why);
    }

    if (CHECK) {
        console.log('\n--check: nothing written');
        return;
    }

    const saved = knowledge.save(OUT, built);
    const size = (fs.statSync(path.join(OUT, 'docs.jsonl')).size / 1024 / 1024).toFixed(2);
    console.log('\nwritten to ' + saved.dir);
    console.log('  docs.jsonl   ' + size + ' MB');
    console.log('  postings     ' + saved.postings + ' terms');
    console.log('  took ' + ((Date.now() - t0) / 1000).toFixed(1) + 's');

    /* prove search works, not just that files were written */
    const probes = process.env.WT_PROBES
        ? JSON.parse(process.env.WT_PROBES)
        : ['worker_concurrency', 'airflow pool slots', 'gcs deploy', 'ควบคุม DAG'];
    console.log('\nsearch probes');
    for (const q of probes) {
        const r = knowledge.search(built.state, q, 3);
        console.log('  "' + q + '" -> ' + r.hits.length + ' hit(s)');
        for (const h of r.hits) console.log('      ' + h.score.toFixed(1).padStart(7) + '  ' + h.path + ':' + h.from);
    }
})().catch(e => { console.error('failed: ' + (e && e.stack || e)); process.exit(1); });

// time: real 2026-12-16T04:04:06.613Z  |  warped 2026-12-16T04:04:32.175Z (+00:00:17.346)  |  5.0x  |  saved 17.346s  |  real 00:00:08.673  |  modelled 00:00:26.019  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
