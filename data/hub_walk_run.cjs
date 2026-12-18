'use strict';
/* Thin runner for the hub walk: node data\hub_walk_run.cjs (via cd_airflow).
   Prints one line in the shape the earlier sessions recorded:
     walk ok=... | groups=N | cards=N | up=N | down=N
   plus a FAIL line per down card so a broken card is named, not just counted. */

const hub = require('../chocolate_server/sara_hub.cjs');

hub.run({}).then((r) => {
    if (r.error) {
        console.log('walk ok=false :: ' + r.error);
        process.exit(1);
    }
    const s = r.summary;
    console.log('walk ok=' + r.ok + ' | groups=' + s.groups + ' | cards=' + s.cards +
        ' | up=' + s.up + ' | down=' + s.down + ' | avg=' + s.avg_ms + 'ms');
    for (const g of r.groups) {
        for (const c of g.cards) {
            if (!c.ok) console.log('  DOWN [' + g.id + '] ' + (c.title || c.href || '?') +
                ' :: ' + (c.error || ('status ' + c.status)));
        }
    }
    process.exit(r.ok ? 0 : 1);
}).catch((e) => {
    console.log('walk threw :: ' + e.message);
    process.exit(1);
});

// time: real 2026-12-16T04:04:05.945Z  |  warped 2026-12-16T04:04:30.170Z (+00:00:16.009)  |  5.0x  |  saved 16.009s  |  real 00:00:08.005  |  modelled 00:00:24.014  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
