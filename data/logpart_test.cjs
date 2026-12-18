'use strict';

/* logpart on a throwaway folder: no real log is touched.
   Run: node data/logpart_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const ROOT = path.join(os.tmpdir(), 'opencode', 'logpart_test');
const DATA = path.join(ROOT, 'data');
const ARCHIVE = path.join(DATA, 'log_archive');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  ok    ' + l + (d ? '  [' + d + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + l + (d ? '  [' + d + ']' : '')); }
};

const MB = 1024 * 1024;
const day = (n) => {
    const d = new Date(Date.now() - n * 86400000);
    const p = (x) => String(x).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};

const line = (ts, i) =>
    ts + ' [INFO] svc thing happened, entry ' + i + ' ' + 'x'.repeat(40);

fs.rmSync(ROOT, { recursive: true, force: true });
fs.mkdirSync(DATA, { recursive: true });

/* three days of a 6 MB log, so partitioning by date is actually exercised.
   Written oldest-first, the order a real log has. The module starts from the file's
   mtime and only honours a day that moves *forward*; a fixture that wrote newest-first
   into a file touched two days ago looks like time running backwards, and every line
   correctly lands in the one partition instead of three. */
const logName = path.join(DATA, 'svc_test.err.log');
const fd = fs.openSync(logName, 'w');
let perDay = 0;
for (const age of [2, 1, 0]) {          /* oldest first */
    for (let i = 0; i < 12000; i++) {
        const l = line(day(age) + ' 12:00:00', i) + '\n';
        fs.writeSync(fd, l);
        perDay += Buffer.byteLength(l);
    }
}
fs.closeSync(fd);
/* the newest day in the file is today, so no backdating is needed */
const before = fs.statSync(logName).size;
console.log('  made a ' + (before / MB).toFixed(1) + ' MB log over 3 days');

process.env.WT_PROJECT_ROOT = ROOT;
const logpart = require('./logpart.cjs');
const { ARCHIVE: A } = logpart;

/* the module resolved its paths at require time, from the env var above */
ok('archive path follows the project root', A.startsWith(ROOT), A);

const survey = logpart.survey();
ok('survey finds the test log', survey.length === 1, survey.length + ' found');
ok('marked active (written just now)', survey[0].active === true, 'active=' + survey[0].active);

console.log('\n  === partition it ===');
const r = logpart.partitionFile(survey[0], false);
ok('partitioning succeeded', r.ok, r.ok ? '' : r.error);
ok('every byte accounted for', r.bytes === before, r.bytes + ' vs ' + before);
/* Three days of ~1.2 MB each: three partitions, not thousands. */
ok('split into 3 day partitions', r.parts.length === 3, r.parts.length + ' parts');
const days = r.parts.map(p => (p.name.match(/(\d{4}-\d{2}-\d{2})/) || [])[1]);
ok('one partition per day', new Set(days).size === 3, JSON.stringify(days));
ok('days are in chronological order', days.join() === days.slice().sort().join(), days.join(' '));
const names = r.parts.map(p => p.name);
ok('partition names carry the day', names.every(n => /\.\d{4}-\d{2}-\d{2}/.test(n)), names[0]);

console.log('\n  === content is preserved, not just counted ===');
let totalBack = 0, sampleFound = false, lineCount = 0;
for (const p of r.parts) {
    const body = fs.readFileSync(path.join(A, p.name), 'utf8');
    totalBack += Buffer.byteLength(body);
    lineCount += body.split('\n').filter(Boolean).length;
    if (body.indexOf('entry 11999') !== -1) sampleFound = true;
}
ok('no bytes lost', totalBack === before, totalBack + ' vs ' + before);
ok('all 36000 lines present', lineCount === 36000, lineCount);
ok('a line from the end is found', sampleFound);

console.log('\n  === a size-bounded log splits by size, not day ===');
const bigName = path.join(DATA, 'svc_big.err.log');
const fd2 = fs.openSync(bigName, 'w');
for (let i = 0; i < 40000; i++) {
    fs.writeSync(fd2, day(0) + ' 12:00:00 [INFO] ' + 'y'.repeat(300) + ' ' + i + '\n');
}
fs.closeSync(fd2);
const bigBytes = fs.statSync(bigName).size;
const s2 = logpart.survey();
const bigEntry = s2.find(f => f.name === 'svc_big.err.log');
const r2 = logpart.partitionFile(bigEntry, false);
ok('a ' + (bigBytes / MB).toFixed(1) + ' MB single-day log fits one partition', r2.parts.length === 1, r2.parts.length + ' parts');
ok('each part is under the cap', r2.parts.every(p => p.bytes <= 512 * MB),
    Math.max(...r2.parts.map(p => p.bytes / MB)).toFixed(0) + ' MB max');
ok('bytes preserved', r2.bytes === bigBytes, r2.bytes + ' vs ' + bigBytes);

console.log('\n  === prune keeps the newest ===');
/* three day partitions exist by now, plus one from the size test, so keeping 2 must
   drop the surplus. */
const beforePrune = fs.readdirSync(A).length;
const pr = logpart.prune(2, false);
ok('dropped the surplus', pr.removed.length === beforePrune - 2,
    beforePrune + ' before, ' + pr.removed.length + ' dropped, ' + pr.kept + ' kept');
ok('exactly 2 remain', fs.readdirSync(A).length === 2, fs.readdirSync(A).length + ' files left');

console.log('\n  === an empty log is recognised ===');
fs.writeFileSync(path.join(DATA, 'svc_empty.err.log'), '');
const s3 = logpart.survey();
const e = s3.find(f => f.name === 'svc_empty.err.log');
ok('flagged empty', e && e.empty === true);
const r3 = logpart.partitionFile(e, true);
ok('dry run of an empty log writes nothing', r3.empty === true && r3.parts.length === 0);

console.log('\n  === dry run writes nothing ===');
const dryName = path.join(DATA, 'svc_dry.err.log');
fs.writeFileSync(dryName, line(day(0), 1) + '\n' + line(day(0), 2) + '\n');
const beforeCount = fs.readdirSync(A).length;
const s4 = logpart.survey();
logpart.partitionFile(s4.find(f => f.name === 'svc_dry.err.log'), true);
ok('archive unchanged by a dry run', fs.readdirSync(A).length === beforeCount);

fs.rmSync(ROOT, { recursive: true, force: true });
console.log('\n  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.983Z  |  warped 2026-12-16T04:04:30.287Z (+00:00:16.088)  |  5.0x  |  saved 16.088s  |  real 00:00:08.043  |  modelled 00:00:24.131  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
