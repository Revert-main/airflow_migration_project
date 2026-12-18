'use strict';
/* Smoke test for chocolate_server/ipmap.cjs: report() must return the full
   standard + retired tables with a live ping answer for every row. */
const ipmap = require('../chocolate_server/ipmap.cjs');

ipmap.report().then((r) => {
    const all = r.standard.concat(r.retired);
    const noPing = all.filter((x) => typeof x.alive !== 'boolean');
    const std130 = r.standard.find((x) => x.ip === '192.168.108.130');
    const old10 = r.retired.find((x) => x.ip === '192.168.1.10');
    console.log('standard=' + r.standard.length + ' retired=' + r.retired.length +
        ' inventories=' + r.inventories.length);
    console.log('alive: ' + r.standard.filter((x) => x.alive).map((x) => x.ip + '(' + x.ms + 'ms)').join(' '));
    console.log('down : ' + r.retired.filter((x) => !x.alive).length + '/' + r.retired.length);
    let ok = noPing.length === 0;
    if (!std130 || !std130.standard) { console.log('FAIL: .130 not marked standard'); ok = false; }
    if (!old10) { console.log('FAIL: .10 missing from retired'); ok = false; }
    if (noPing.length) { console.log('FAIL: no ping answer for ' + noPing.map((x) => x.ip).join(',')); ok = false; }
    const withRefs = r.standard.filter((x) => x.refCount > 0).length;
    console.log('standard rows with file references: ' + withRefs + '/' + r.standard.length);
    console.log(ok ? 'IPMAP SMOKE PASS' : 'IPMAP SMOKE FAIL');
    process.exit(ok ? 0 : 1);
}).catch((e) => { console.log('THREW: ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:05.952Z  |  warped 2026-12-16T04:04:30.193Z (+00:00:16.025)  |  5.0x  |  saved 16.025s  |  real 00:00:08.012  |  modelled 00:00:24.037  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
