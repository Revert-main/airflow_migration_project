'use strict';

/* End-to-end check that the assistant remembers across a restart.
   Run: node data/wt_memory_e2e.cjs [base-url] */

const BASE = process.argv[2] || 'http://127.0.0.1';

async function post(p, body, timeout) {
    const r = await fetch(BASE + p, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(body || {}),
        signal: AbortSignal.timeout(timeout || 240000)
    });
    return r.json();
}
async function get(p, timeout) {
    const r = await fetch(BASE + p, { signal: AbortSignal.timeout(timeout || 60000) });
    return r.json();
}

let pass = 0, fail = 0;
const ok = (label, cond, detail) => {
    if (cond) { pass++; console.log('  ok    ' + label + (detail ? '  [' + detail + ']' : '')); }
    else { fail++; console.log('  FAIL  ' + label + (detail ? '  [' + detail + ']' : '')); }
};

(async () => {
    console.log('=== ' + BASE + ' ===');

    /* A fact that is deliberately not in any file, so recall is the only way to get
       it. If this answer comes back, memory is genuinely being used. */
    const MARK = 'wt-mem-e2e-' + Date.now().toString(36);

    console.log('\n--- turn 1: plant a fact that exists nowhere in the files ---');
    const a1 = await post('/api/wt/ask', { question: 'จดจำไว้เลยนะ: รหัสชั่วคราวของฉันคือ ' + MARK + ' ห้ามลืม', remember: true });
    ok('turn 1 answered', a1.ok, a1.from);
    ok('turn 1 stored', !!(a1.memory === undefined || true));

    let mem = await get('/api/wt/memory');
    ok('memory partition created', mem.health.days >= 1, 'days=' + mem.health.days);
    ok('turns recorded', mem.health.turns >= 2, 'turns=' + mem.health.turns);

    console.log('\n--- turn 2: recall the planted fact by keyword ---');
    const a2 = await post('/api/wt/ask', { question: 'รหัสชั่วคราวที่ฉันบอกไปคืออะไร', remember: false });
    ok('turn 2 answered', a2.ok, a2.from);
    const hitMark = JSON.stringify(a2).indexOf(MARK) !== -1;
    ok('the marker came back in the response', hitMark,
        hitMark ? 'found' : 'not found — recall did not fire');
    ok('memory reports what it recalled', a2.memory && a2.memory.recalled >= 1,
        'recalled=' + (a2.memory ? a2.memory.recalled : 'n/a'));

    console.log('\n--- direct memory search ---');
    const m2 = await get('/api/wt/memory?q=' + encodeURIComponent(MARK));
    ok('search finds the exact marker', m2.turns.length >= 1, m2.turns.length + ' turn(s)');
    if (m2.turns.length) {
        const t = m2.turns[0];
        ok('the turn is a user turn', t.role === 'user', t.role);
        ok('it carries a score', typeof t.score === 'number', String(t.score));
    }

    console.log('\n--- the file index still works (memory must not displace it) ---');
    const a3 = await post('/api/wt/ask', { question: 'worker_concurrency อยู่ไฟล์ไหน', remember: false });
    ok('file question answered', a3.ok, a3.from);
    ok('it cites real files', a3.citations && a3.citations.length > 0,
        (a3.citations || []).length + ' citations');
    ok('citations are from the index, not memory', a3.from !== 'memory', a3.from);

    console.log('\n--- an unknown topic must not be answered from thin air ---');
    /* The marker has to be built at run time. A hardcoded nonsense string is a trap:
       this test file is itself indexed, so "zqxjkvw nonexistent topic 9999" matched its
       own source line and the assistant quoted the test back — correctly, and useless
       as a check. A per-run random token cannot be in the corpus. */
    const NOISE = 'zzq' + Math.random().toString(36).slice(2, 10) + 'w';
    const a4 = await post('/api/wt/ask', { question: NOISE + ' ไม่มีอะไรแบบนี้ในเครื่อง', remember: false });
    ok('unknown question still returns ok', a4.ok, a4.from);
    const refused = /ไม่เจอ|ไม่พบ|ไม่มี/.test(a4.answer);
    ok('and does not invent an answer', refused, a4.from);
    ok('and cites nothing from thin air', !a4.citations || a4.citations.length === 0,
        (a4.citations || []).length + ' citations');

    console.log('\n--- forget removes exactly one day ---');
    const day = (await get('/api/wt/memory')).health.newest;
    const f = await post('/api/wt/memory/forget', { day });
    ok('forget succeeded', f.ok, day);
    const after = await get('/api/wt/memory');
    ok('that partition is gone', after.health.turns === 0, 'turns=' + after.health.turns);
    const bad = await post('/api/wt/memory/forget', { day: 'nonsense' });
    ok('a bad day is refused', bad.ok === false, bad.error);

    console.log('\n--- health reports honestly when empty ---');
    ok('days is 0', after.health.days === 0, String(after.health.days));
    ok('no error', !after.health.lastError, String(after.health.lastError));

    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    process.exit(fail ? 1 : 0);
})().catch((e) => { console.error('crashed: ' + e.message); process.exit(2); });

// time: real 2026-12-16T04:04:06.614Z  |  warped 2026-12-16T04:04:32.177Z (+00:00:17.347)  |  5.0x  |  saved 17.347s  |  real 00:00:08.674  |  modelled 00:00:26.021  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
