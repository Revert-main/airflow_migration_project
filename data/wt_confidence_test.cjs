'use strict';

/* Does the confidence gate keep real questions and drop noise?
   Run: node data/wt_confidence_test.cjs */

const knowledge = require('../chocolate_server/whatisthis/knowledge.cjs');
const answerer = require('../chocolate_server/whatisthis/answer.cjs');

const DIR = process.argv[2] ||
    'F:/Users/User/airflow_migration_project/infinity_memory/wt_index';

const { state } = knowledge.load(DIR);
if (!state) { console.error('no index at ' + DIR); process.exit(2); }

/* Pull the gate out of answer() by asking it through the real path, but with the model
   disabled, so the only thing under test is retrieval plus the gate. */
async function accepts(q) {
    const r = await answerer.answer({ question: q, state, manifest: null, allowModel: false });
    return {
        from: r.from,
        answer: r.answer,
        cites: (r.citations || []).length,
        citeList: (r.citations || []).map(c => c.source + ' ' + c.path)
    };
}

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  ok    ' + label + (detail ? '  [' + detail + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + label + (detail ? '  [' + detail + ']' : '')); }
};

/* Questions that must produce real, cited answers. */
const REAL = [
    ['worker_concurrency อยู่ไฟล์ไหน', /RUNBOOK|af_limits|af_cfg/],
    ['gs deploy ต้องแก้อะไร', /gs_|gcs|GRANT|pipeline/i],
    ['af_unlimited ทำอะไร', /af_unlimited|af_limits|af_apply/],
    ['sql_alchemy_conn ตั้งยังไง', /airflow\.cfg|af_db_pool/],
    ['ComfyUI คืออะไร', /ComfyUI|ai_studio/]
];

/* Strings that appear nowhere, generated per run so this test file cannot match them. */
const noise = (n) => Array.from({ length: n }, () =>
    'zzq' + Math.random().toString(36).slice(2, 9)).join(' ');

(async () => {
    console.log('=== questions that must be answered from the index ===');
    for (const [q, expect] of REAL) {
        const r = await accepts(q);
        /* Checked against the citations, not the prose: the gate's job is to find the
           right *files*, and a correct answer may paraphrase rather than quote. */
        const paths = r.citeList || [];
        ok(q.slice(0, 34), r.cites > 0 && expect.test(paths.join(' ')),
            r.from + ', ' + r.cites + ' cites, ' + paths.slice(0, 2).join(' '));
    }

    console.log('\n=== noise that must NOT be answered ===');
    for (const n of [1, 2, 3]) {
        const q = noise(n) + ' ไม่มีอะไรแบบนี้ในเครื่อง';
        const r = await accepts(q);
        ok('random x' + n + ' -> refused', r.cites === 0 && /ไม่เจอ|ไม่พบ|ไม่มี/.test(text(r)),
            r.from + ', ' + r.cites + ' cites');
    }

    console.log('\n=== a single real word in a sentence of noise still works ===');
    {
        const q = noise(2) + ' worker_concurrency คืออะไร';
        const r = await accepts(q);
        ok('noise + a real identifier', r.cites > 0, r.from + ', ' + r.cites + ' cites');
    }

    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('crashed: ' + e.message); process.exit(2); });

function text(r) { return r.answer || ''; }

// time: real 2026-12-16T04:04:06.612Z  |  warped 2026-12-16T04:04:32.173Z (+00:00:17.345)  |  5.0x  |  saved 17.345s  |  real 00:00:08.672  |  modelled 00:00:26.017  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
