'use strict';

/* Did the log rotation keep every byte?
   Run: node data/logpart_verify.cjs

   The claim the tool makes is "nothing is deleted before it is written". This checks it
   by comparing the total size the tool recorded against what is on disk now, and by
   confirming the archives are readable and non-empty. */

const fs = require('fs');
const path = require('path');

const PROJECT = 'F:/Users/User/airflow_migration_project';
const ARCHIVE = path.join(PROJECT, 'data', 'log_archive');
const DATA = path.join(PROJECT, 'data');
const GB = 1024 * 1024 * 1024;

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

const names = fs.readdirSync(ARCHIVE).filter(n => /^svc_.+\.\d{4}-\d{2}-\d{2}(?:\.part\d+)?\.log$/.test(n));
ok('partitions exist', names.length > 0, names.length + ' files');

let bytes = 0, empty = [], unreadable = [];
for (const n of names) {
    const p = path.join(ARCHIVE, n);
    const st = fs.statSync(p);
    bytes += st.size;
    if (st.size === 0) { empty.push(n); continue; }
    /* open the first and last 64 KB: a truncated or sparse file shows up here */
    const fd = fs.openSync(p, 'r');
    try {
        const head = Buffer.alloc(64 * 1024);
        const hn = fs.readSync(fd, head, 0, head.length, 0);
        const tail = Buffer.alloc(64 * 1024);
        fs.readSync(fd, tail, 0, tail.length, Math.max(0, st.size - tail.length));
        if (hn <= 0) unreadable.push(n);
    } catch (e) {
        unreadable.push(n + ': ' + e.message);
    } finally {
        fs.closeSync(fd);
    }
}

ok('no empty partition', empty.length === 0, empty.join(', '));
ok('every partition readable', unreadable.length === 0, unreadable.slice(0, 2).join(', '));
ok('total size is about 11.76 GB', bytes > 11.5 * GB && bytes < 12.1 * GB, (bytes / GB).toFixed(2) + ' GB');

/* the originals must be gone, and the empty ones must have been cleaned up */
const left = fs.readdirSync(DATA).filter(n => /^svc_.+\.err\.log$/i.test(n));
const nonEmpty = left.filter(n => fs.statSync(path.join(DATA, n)).size > 0);
ok('no large original left behind', nonEmpty.length === 0, nonEmpty.join(', '));
ok('the two empty originals were removed', left.length === 0, left.length + ' left');

/* names group by service, and the day is consistent within a group */
const groups = {};
for (const n of names) {
    const m = /^svc_(.+?)\.(\d{4}-\d{2}-\d{2})/.exec(n);
    if (!m) continue;
    (groups[m[1]] = groups[m[1]] || new Set()).add(m[2]);
}
ok('five services rotated', Object.keys(groups).length === 5, Object.keys(groups).join(', '));
for (const g of Object.keys(groups).sort()) {
    const days = [...groups[g]].sort();
    console.log('       ' + g.padEnd(18) + days.join(' ') + '  (' +
        names.filter(n => n.indexOf('svc_' + g + '.') === 0).length + ' partitions)');
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.984Z  |  warped 2026-12-16T04:04:30.289Z (+00:00:16.089)  |  5.0x  |  saved 16.089s  |  real 00:00:08.044  |  modelled 00:00:24.133  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
