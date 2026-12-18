'use strict';

/* The stage strip's one-liners, against real files on disk.
   Run: node data/cd_airflow.cjs -t 90 summarise_test.cjs */

const fs = require('fs');
const os = require('os');
const path = require('path');

const MOD = path.join(__dirname, '..', 'chocolate_server', 'whatisthis');
const index = fs.readFileSync(path.join(MOD, 'index.cjs'), 'utf8');

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

/* The function is taken out of index.cjs rather than retyped, so this checks the code
   that ships. A copy here would pass while the real one stayed broken. */
const m = /function summariseStage\(id, j\) \{[\s\S]*?\n    \}/.exec(index);
ok('summariseStage could be found in index.cjs', !!m);
if (!m) { console.log('  ' + fail + ' failed'); process.exit(1); }
const summarise = new Function('return ' + m[0])();

/* Build the file exactly the way the route does, then read it back the way the
   /studio/run route does. Round-tripping through disk is the point: the numbers that
   were wrong were wrong *after* JSON.parse, when the arrays are still arrays. */
const written = (id, data) => JSON.parse(JSON.stringify(
    Object.assign({ at: new Date().toISOString(), ms: 1 }, data,
        { ok: true, stage: id, ms: 1, data: data })));

console.log('=== the brief ===');
{
    const s = summarise('brief', written('brief', { summary: 'ทำบอทสำหรับเครื่องนี้' }));
    ok('it shows the summary', s === 'ทำบอทสำหรับเครื่องนี้', s);
    ok('and never says "[object Object]"', s.indexOf('object') === -1, s);
    ok('a brief with no summary still says something', !!summarise('brief', written('brief', {})));
}

console.log('');
console.log('=== the storyboard ===');
{
    const j = written('storyboard', {
        title: 'ตัวอย่างสั้น', lengthSeconds: 60,
        shots: [
            { n: 1, seconds: 20, visual: 'หน้าจอเปิด' },
            { n: 2, seconds: 25, visual: 'กดปุ่ม' },
            { n: 3, seconds: 15, visual: 'ผลลัพธ์' }
        ]
    });
    const s = summarise('storyboard', j);
    ok('it counts the shots', /3 ภาพ/.test(s), s);
    ok('it sums the seconds', /60 วินาที/.test(s), s);
    ok('it shows the title', /ตัวอย่างสั้น/.test(s), s);
    ok('it never prints an object', s.indexOf('object') === -1, s);
    ok('it never prints a bare question mark', s.indexOf('?') === -1, s);
}

console.log('');
console.log('=== the plan ===');
{
    const j = written('plan', {
        summary: 'แผน',
        steps: [{ n: 1, title: 'อ่านไฟล์' }, { n: 2, title: 'เขียน' }],
        before_you_start: ['ต้องมี index', 'ต้องมีโมเดล']
    });
    const s = summarise('plan', j);
    ok('it counts the steps', /2 ขั้นตอน/.test(s), s);
    ok('it counts before_you_start', /2 อย่างก่อน/.test(s), s);
    ok('it never prints an object', s.indexOf('object') === -1, s);
}

console.log('');
console.log('=== the graph ===');
{
    const j = written('graph', {
        title: 'ท่อ',
        nodes: [{ id: 'a', type: 'start' }, { id: 'b', type: 'step' }, { id: 'c', type: 'end' }],
        edges: [{ from: 'a', to: 'b' }, { from: 'b', to: 'c' }]
    });
    const s = summarise('graph', j);
    ok('it counts the nodes', /3 จุด/.test(s), s);
    ok('it counts the edges', /2 เส้น/.test(s), s);
    ok('it never prints an object', s.indexOf('object') === -1, s);
}

console.log('');
console.log('=== the code ===');
{
    const s = summarise('code', written('code', {
        summary: 'โค้ด', files: [{ path: 'a.cjs' }, { path: 'b.cjs' }]
    }));
    ok('it counts the files', /2 ไฟล์/.test(s), s);
    ok('and says nothing was written', /ยังไม่ถูกเขียนลงดิสก์/.test(s), s);
    ok('it never prints an object', s.indexOf('object') === -1, s);
}

console.log('');
console.log('=== every stage, with nothing in the file ===');
{
    for (const id of ['brief', 'storyboard', 'plan', 'graph', 'code']) {
        const s = summarise(id, written(id, {}));
        ok(id + ' says something rather than nothing', !!s, JSON.stringify(s));
        ok(id + ' does not print an object or NaN',
            s.indexOf('object') === -1 && s.indexOf('NaN') === -1, JSON.stringify(s));
    }
}

console.log('');
console.log('=== a file that is not an object at all ===');
{
    ok('a null file does not throw', summarise('plan', null) !== undefined);
    ok('a stage with no entries does not throw', summarise('graph', { nodes: 'not an array' }).indexOf('object') === -1);
}

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:06.155Z  |  warped 2026-12-16T04:04:30.800Z (+00:00:16.430)  |  5.0x  |  saved 16.430s  |  real 00:00:08.215  |  modelled 00:00:24.645  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
