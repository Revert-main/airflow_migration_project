'use strict';

/* A question in a chat window must not become a command.
 *
 * The turn that exposed it: "รันสคริปต์ gs_inventory.ps1 ให้หน่อย" took 124 seconds and
 * came back reporting its own tool error. The gateway path had a guard for exactly this —
 * watch the transcript, and if a tool part appears before any words, abort and re-ask —
 * but `opencode run` has no such lever. By the time a tool part is visible the command
 * has run and the wait has been paid, so the only place to decide is before the spawn.
 *
 * The decision is question against instruction, and it cannot be "does it mention a
 * script": both forms of the message name the same file. It is whether the person asked
 * for the work or asked about it — and an explicit "ช่วย/รัน/แก้" has to beat a trailing
 * question mark, because people write "รันให้หน่อย?" and mean it.
 *
 * Run: node data/cd_airflow.cjs -t 120 botphotal_chat_only_test.cjs */

const path = require('path');
const prompt = require(path.join(__dirname, '..', 'chocolate_server', 'botphotal', 'prompt.cjs'));

let pass = 0, fail = 0;
const ok = (l, c, d) => {
    if (c) { pass++; console.log('  PASS  ' + l); }
    else { fail++; console.log('  FAIL  ' + l + (d !== undefined ? '  [' + d + ']' : '')); }
};

console.log('=== an instruction may use tools ===');
const orders = [
    'รันสคริปต์ gs_inventory.ps1 ให้หน่อย',
    'ช่วยแก้ DAG ที่พังอยู่ให้หน่อย',
    'สร้างไฟล์ config.json ให้ฉัน',
    'restart airflow ให้หน่อย',
    'deploy ขึ้น local',
    'run the scan for me',
    'fix the failing dag'
];
for (const t of orders) ok('"' + t.slice(0, 30) + '" is work, not a question',
    prompt.isQuestion(t) === false);

console.log('');
console.log('=== a question is answered, not acted on ===');
const asks = [
    'สคริปต์ gs_inventory.ps1 ทำอะไร',
    'DAG ตัวไหนทำอะไรบ้าง',
    'อยู่ตรงไหน',
    'ทำไม scheduler ไม่ทำงาน',
    'worker_concurrency คืออะไร',
    'อะไรคือ crdt',
    'how does the scheduler work'
];
for (const t of asks) ok('"' + t.slice(0, 30) + '" is a question',
    prompt.isQuestion(t) === true);

console.log('');
console.log('=== a question mark does not defeat an instruction ===');
/* The case that makes the ordering matter. "รันให้หน่อย?" asks for the run; treating the
 * mark as the whole signal would tell a model that had been given a job to answer in
 * prose, and the person would wait for nothing. */
ok('"รันสคริปต์ให้หน่อย?" still counts as work',
    prompt.isQuestion('รันสคริปต์ให้หน่อย?') === false);
ok('"แก้ให้หน่อย ok?" still counts as work',
    prompt.isQuestion('แก้ให้หน่อย ok?') === false);
ok('"รันไหม?" still counts as work',
    prompt.isQuestion('รันไหม?') === false);

console.log('');
console.log('=== the turn prompt carries the clause only when it should ===');
/* "scheduler ติดอะไรไว้" for the engineering half, not "รันสคริปต์ให้หน่อย".
 *
 * ENG_RE is a list of symptoms and machinery — scheduler, dag, พัง, ค้าง, รอ — and สคริปต์ is
 * not in it. Running a named file is an order that does not need the engineering context
 * block, so that text legitimately gets the short prompt and this assertion was checking
 * a turn that was never engineering. It read as a failure of the block rather than of the
 * example, which is the more expensive way to be wrong. */
const asOrder = prompt.buildTurnPrompt('scheduler ติดอะไรไว้บ้าง', { noTools: false });
const asQuestion = prompt.buildTurnPrompt('สคริปต์นี้ทำอะไร', { noTools: true });
ok('an instruction turn is not told to hold its tools',
    asOrder.indexOf('THIS TURN IS A QUESTION') === -1);
ok('a question turn is told to answer in plain text',
    asQuestion.indexOf('THIS TURN IS A QUESTION') !== -1);
ok('and is told to give the command instead of running it',
    /exact command/.test(asQuestion));
/* The base is PREAMBLE; the tool rules and the engineering block are an addition to it,
   present only when the turn is about the system. So the shared part is PREAMBLE's own
   identity line, and the difference is the block — which is what these two check. */
ok('both turns start from the same base', asOrder.indexOf('You are Photal') !== -1 &&
    asQuestion.indexOf('You are Photal') !== -1);
ok('and an engineering turn gets the engineering block',
    asOrder.indexOf('ENGINEERING STYLE') !== -1);
ok('a non-engineering turn does not',
    asQuestion.indexOf('ENGINEERING STYLE') === -1,
    'the tool rules are what a casual question must not be carrying');

console.log('');
console.log('=== the prompt no longer tells a chat window to edit files ===');
/* The cause of the tool call: the system prompt said "you can read and edit files
   directly" and "actually write the file with your file tools", which in a chat window is
   an instruction to act. It now says tools are allowed for work and are not for answers. */
ok('it does not tell the model to just write the file',
    !/actually write the file with your file tools/.test(prompt.ENGINEERING));
ok('it says reach for a tool only when told to do the work',
    /only when the message is an instruction/.test(prompt.ENGINEERING));
ok('and it warns that a tool call costs a minute of a visible spinner',
    /spinner/.test(prompt.ENGINEERING));

console.log('');
console.log('=== the guard is used on the direct path, not only the gateway ===');
const fs = require('fs');
const idx = fs.readFileSync(
    path.join(__dirname, '..', 'chocolate_server', 'botphotal', 'index.cjs'), 'utf8');
ok('index.cjs asks isQuestion before spawning',
    /isQuestion\(text\)/.test(idx));
/* The turn prompt later gained a memory slot; the guard still has to be the
 * `noTools` value handed to buildTurnPrompt, whatever else the options carry. */
ok('and passes it into the prompt',
    /buildTurnPrompt\(text,\s*\{\s*noTools:\s*chatOnly\s*,/.test(idx));

console.log('');
console.log('  ' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.494Z  |  warped 2026-12-16T04:04:25.818Z (+00:00:13.108)  |  5.0x  |  saved 13.108s  |  real 00:00:06.554  |  modelled 00:00:19.662  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
