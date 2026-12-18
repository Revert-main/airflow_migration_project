'use strict';
const assert = require('assert');
const mod = require(process.argv[2]);
const retry = typeof mod === 'function' ? mod : mod.retry;
(async () => {
    assert.strictEqual(typeof retry, 'function', 'exports a function');
    let calls = 0;
    const flaky = async () => { calls += 1; if (calls < 3) throw new Error('boom' + calls); return 'done'; };
    assert.strictEqual(await retry(flaky, { attempts: 3 }), 'done', 'succeeds on third');
    assert.strictEqual(calls, 3, 'three calls for attempts=3');

    /* A fresh failing fn per sub-test. Sharing one counter across assertions is what
       made this check fail two otherwise-correct answers: the second sub-test kept
       counting from the first, so onRetry saw 'nope3' where the test expected 'nope1'. */
    const failer = () => { let n = 0; return async () => { n += 1; throw new Error('nope' + n); }; };
    const counter = () => { let n = 0; const f = async () => { n += 1; throw new Error('x'); }; f.count = () => n; return f; };

    let f2 = counter();
    await assert.rejects(() => retry(f2, { attempts: 2 }), /x/, 'last error rethrown');
    assert.strictEqual(f2.count(), 2, 'two calls for attempts=2');

    /* onRetry fires once per *retry*, not once per failure: with attempts=2 there is
       one retry, so the callback runs once with attempt 1. Expecting it on the final
       failure is wrong -- there is nothing after it to retry with. */
    f2 = counter();
    const seen = [];
    await assert.rejects(() => retry(f2, { attempts: 3, onRetry: (e, n) => seen.push([e.message, n]) }));
    assert.strictEqual(f2.count(), 3, 'attempts=3 made three calls');
    assert.deepStrictEqual(seen.map((x) => x[1]), [1, 2], 'onRetry attempts are 1-based, ordered, N-1 of them');
    assert.deepStrictEqual(seen.map((x) => x[0]), ['x', 'x'], 'onRetry got the real error each time');

    f2 = counter();
    await assert.rejects(() => retry(f2, { attempts: 1 }), /x/, 'attempts=1 is one try');
    assert.strictEqual(f2.count(), 1, 'one call for attempts=1');

    f2 = counter();
    await assert.rejects(() => retry(f2, {}), /x/, 'defaults do not loop forever');
    assert.ok(f2.count() >= 1 && f2.count() <= 5, 'default attempts sane: ' + f2.count());

    const noop = failer();

    const syncThrow = () => { throw new Error('sync'); };
    await assert.rejects(() => retry(syncThrow, { attempts: 1 }), /sync/, 'sync throw handled');

    const t0 = Date.now();
    let n = 0;
    await retry(async () => { n += 1; if (n < 2) throw new Error('x'); return 1; }, { attempts: 2, delayMs: 60 });
    assert.ok(Date.now() - t0 >= 40, 'delay honoured');
    console.log('medium ok');
})().catch((e) => { console.error('medium FAIL: ' + e.message); process.exit(1); });

// time: real 2026-12-16T04:04:04.444Z  |  warped 2026-12-16T04:04:25.668Z (+00:00:13.008)  |  5.0x  |  saved 13.008s  |  real 00:00:06.504  |  modelled 00:00:19.512  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
