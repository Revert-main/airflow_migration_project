'use strict';

/* Scratch test for memory.cjs — restart survival, torn writes, forget, prune.
   Run: node data/wt_memory_test.cjs */

const fs = require('fs');
const path = require('path');
const os = require('os');
const { Memory } = require('../chocolate_server/whatisthis/memory.cjs');

const DIR = path.join(os.tmpdir(), 'opencode', 'mem_test');
const ok = (label, got, want) => {
    const pass = String(got) === String(want);
    console.log('  ' + (pass ? 'ok  ' : 'FAIL') + '  ' + label + ': ' + got + (pass ? '' : '  (expected ' + want + ')'));
    return pass;
};

fs.rmSync(DIR, { recursive: true, force: true });

console.log('=== write ===');
const m = new Memory(DIR);
m.append({ role: 'user', text: 'ติดตั้ง ISO ที่ E drive แล้ว ตอนนี้ service รันเป็น Windows service' });
m.append({ role: 'assistant', text: 'ติดตั้งเสร็จแล้ว service ชื่อ whatisthis เปิดพร้อมเครื่อง', from: 'meta' });
m.append({ role: 'user', text: 'worker_concurrency ต้องเป็น 4 ไม่ใช่ 10000' });
m.append({ role: 'assistant', text: 'แก้เป็น 4 แล้ว เพราะ 10000 ทำให้ worker crash', from: 'index', cites: [{ path: 'af_limits_common.sh:1' }] });
m.append({ role: 'user', text: 'บอทนี้ชื่ออะไร' });
ok('turns written', new Memory(DIR).health().turns, 5);

console.log('\n=== after a process restart (new instance, cold cache) ===');
const m2 = new Memory(DIR);
ok('turns survived', m2.health().turns, 5);
ok('thai recall finds the ISO turn', m2.recall('ISO ติดตั้งที่ไหน').turns.length > 0 ? 'yes' : 'no', 'yes');
ok('english recall finds worker_concurrency', m2.recall('worker_concurrency').turns.length, 2);
ok('unknown topic recalls nothing', m2.recall('kubernetes helm chart').turns.length, 0);

console.log('\n=== after a torn write (crash mid-append) ===');
const dayFile = path.join(DIR, fs.readdirSync(DIR)[0]);
fs.appendFileSync(dayFile, '{"id":"broken","ts":1,"text":"half writ');
const m3 = new Memory(DIR);
ok('torn line skipped, rest intact', m3.health().turns, 5);
ok('recall still works', m3.recall('ISO').turns.length > 0 ? 'yes' : 'no', 'yes');
ok('append after a torn line still lands', m3.append({ role: 'user', text: 'เขียนต่อหลังจากเสีย' }), 'true');
ok('turns now', new Memory(DIR).health().turns, 6);

console.log('\n=== empty / junk input is refused, not stored ===');
ok('empty text', m3.append({ role: 'user', text: '   ' }), false);
ok('no text at all', m3.append({}), false);
ok('still 6 turns', new Memory(DIR).health().turns, 6);

console.log('\n=== forget (one whole day) ===');
const fr = m3.forget('2026-09-29');
ok('forget ok', fr.ok, true);
ok('turns after forget', new Memory(DIR).health().turns, 0);
ok('bad day rejected', m3.forget('2026-99-99').ok, false);
ok('non-date rejected', m3.forget('../../etc').ok, false);
ok('missing day reported', m3.forget('2020-01-01').ok, false);

console.log('\n=== prune ===');
const now = new Date();
const older = (n) => {
    const d = new Date(now.getTime() - n * 86400000);
    const p = (x) => String(x).padStart(2, '0');
    return d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate());
};
const mp = new Memory(DIR);
for (const age of [200, 150, 120, 95, 94, 93, 92, 91, 90, 89, 88, 87, 5, 2, 0]) {
    fs.mkdirSync(DIR, { recursive: true });
    fs.writeFileSync(path.join(DIR, older(age) + '.jsonl'), JSON.stringify({ id: 'x' + age, ts: Date.now(), text: 'turn ' + age }) + '\n');
}
const mp2 = new Memory(DIR);
const before = mp2.health().days;
const pr = mp2.prune({ retentionDays: 90 });
ok('partitions before prune', before, 15);
/* 8 are older than 90 days. The one exactly 90 days old is kept: a partition is
   removed only when it is strictly older than the window, so "keep the last 90
   days" means 90 days of data are actually present. */
ok('removed past 90 days', pr.removed.length, 8);
ok('kept the rest', new Memory(DIR).health().days, 7);
ok('oldest kept is inside the window', new Memory(DIR).health().oldest >= older(90) ? 'yes' : 'no', 'yes');

console.log('\n=== health() is honest about being empty ===');
const empty = new Memory(path.join(os.tmpdir(), 'opencode', 'mem_never_used'));
const eh = empty.health();
ok('empty reports 0 turns', eh.turns, 0);
ok('empty has no hit rate yet', String(eh.hitRate), 'null');
ok('empty has no error', String(eh.lastError), 'null');

fs.rmSync(DIR, { recursive: true, force: true });
console.log('\ndone');

// time: real 2026-12-16T04:04:06.614Z  |  warped 2026-12-16T04:04:32.179Z (+00:00:17.349)  |  5.0x  |  saved 17.349s  |  real 00:00:08.674  |  modelled 00:00:26.023  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
