'use strict';

/* Static and live checks for the Sara tool-call skill, note.js and the memory
   values written for Sara. Run through the time-warp wrapper:
     node data\cd_airflow.cjs -k -t 300 sara_tool_call_test.cjs
   No request in this test writes: everything is a GET or a local build(). */

const assert = require('assert');
const fs = require('fs');
const http = require('http');
const path = require('path');
const note = require('./note.js');

const ROOT = path.resolve(__dirname, '..');
const SKILL = path.join(ROOT, '.opencode', 'skills', 'sara-tool-call', 'SKILL.md');
const COPY = 'C:\\sara\\skills\\sara-tool-call\\SKILL.md';
const NOTE_JS = path.join(__dirname, 'note.js');
const SHIFT_LOG = 'E:\\sara_memory\\memory\\log\\2026-11-26.jsonl';
const THAI = /[\u0E00-\u0E7F]/;
const LEGACY_NAME = String.fromCharCode(0x6a, 0x6f, 0x79);

let pass = 0;
function ok(name, condition) {
    assert.ok(condition, name);
    pass++;
    console.log('PASS ' + String(++checks).padStart(2, '0') + ' ' + name);
}
let checks = 0;

function get(route) {
    return new Promise((resolve, reject) => {
        const req = http.get({ host: '127.0.0.1', port: 80, path: route, timeout: 25000 }, res => {
            let data = '';
            res.setEncoding('utf8');
            res.on('data', c => { data += c; });
            res.on('end', () => {
                let json = null;
                try { json = JSON.parse(data); } catch (_) { /* keep raw */ }
                resolve({ status: res.statusCode, json, text: data });
            });
        });
        req.on('timeout', () => req.destroy(new Error('GET timeout ' + route)));
        req.on('error', reject);
    });
}

async function main() {
    const noteSource = fs.readFileSync(NOTE_JS, 'utf8');
    ok('note.js exists', noteSource.length > 1000);
    ok('note.js targets only fixed portal routes',
       note.TARGETS.note.path === '/api/truth/note' && note.TARGETS.learn.path === '/api/sara/learn');
    const hostile = note.parse(['--url', 'http://example.invalid', '--command', 'dir', '--path', 'C:\\']);
    ok('note.js ignores caller URL, path and command flags',
       hostile.unknown.includes('--url') && hostile.unknown.includes('--command') &&
       hostile.unknown.includes('--path') && !('url' in hostile) && !('command' in hostile));
    ok('note.js uses English source only', !THAI.test(noteSource));

    const good = note.build({ text: 'Tool-call skill smoke note', kind: 'work', source: 'sara-tool' });
    ok('note.js builds a valid work note', good.ok && good.note.kind === 'work');
    ok('note.js refuses a credential-like text',
       note.build({ text: 'api_key=abcdefghijklmnop' }).blocked === true);
    ok('note.js refuses the banned legacy name',
       note.build({ text: 'hello ' + LEGACY_NAME + ' world' }).blocked === true);
    ok('note.js refuses an unknown kind', !note.build({ text: 'x', kind: 'promise' }).ok);
    ok('note.js dry-run builds both bodies without sending',
       note.build({ text: 'x', learn: true, dryRun: true }).learn.requested === true);

    const skill = fs.readFileSync(SKILL, 'utf8');
    ok('project skill exists with frontmatter', /^---\nname: sara-tool-call/m.test(skill));
    ok('skill documents the measured Python path', skill.includes('.venv\\Scripts\\python.exe'));
    ok('skill documents note.js and PowerShell',
       skill.includes('data\\note.js') && skill.includes('pwsh -NoProfile -File'));
    ok('skill documents both memory routes',
       skill.includes('POST /api/sara/memory') && skill.includes('POST /api/sara/learn'));
    ok('skill documents the tool catalog and drive',
       skill.includes('/api/sara/workbench/tools') && skill.includes('/api/sara/drive'));
    ok('skill uses English only', !THAI.test(skill));
    ok('Sara drive holds an identical skill copy',
       fs.existsSync(COPY) && fs.readFileSync(COPY, 'utf8') === skill);

    ok('shift log directory exists', fs.existsSync(path.dirname(SHIFT_LOG)));

    const drive = await get('/api/sara/drive');
    ok('live GET /api/sara/drive is 200 with the skill', drive.status === 200 &&
       JSON.stringify(drive.json || {}).includes('sara-tool-call'));
    const memory = await get('/api/sara/memory?q=tool-call&limit=10');
    ok('live Sara memory recalls the tool-call value', memory.status === 200 &&
       JSON.stringify(memory.json || {}).includes('Sara tool-call'));
    const learn = await get('/api/sara/learn?q=tool-call&limit=10');
    ok('live Sara learned memory recalls the tool-call value', learn.status === 200 &&
       Array.isArray(learn.json.items) && learn.json.items.length > 0);
    const settings = await get('/api/sara/settings');
    ok('live GET /api/sara/settings is 200', settings.status === 200 && settings.json.ok === true);

    console.log('PASS ' + pass + ' / ' + checks);
}

main().catch(e => {
    console.error('FAIL ' + (e && e.message ? e.message : e));
    process.exitCode = 1;
});

// time: real 2026-12-16T04:04:06.116Z  |  warped 2026-12-16T04:04:30.684Z (+00:00:16.352)  |  5.0x  |  saved 16.352s  |  real 00:00:08.176  |  modelled 00:00:24.528  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
