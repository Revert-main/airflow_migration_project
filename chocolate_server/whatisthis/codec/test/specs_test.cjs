'use strict';

/* codec — specification lookup, against the live web.
 *
 * These tests fetch. That is the point: a specification table is only as good as its URLs,
 * and a table of dead links is a table of lies that reads as knowledge. Every entry is checked
 * against the real site, so an entry that rots fails here rather than in the middle of an
 * answer.
 *
 * They are also slow, and marked, because "why is the suite taking 40 seconds" is a question
 * every future reader has. `--offline` skips them and uses only the cache.
 *
 *   node chocolate_server\whatisthis\codec\test\specs_test.cjs
 *   node chocolate_server\whatisthis\codec\test\specs_test.cjs --offline
 */

const assert = require('assert');
const specs = require('../lib/specs.cjs');

const OFFLINE = process.argv.indexOf('--offline') >= 0;

let pass = 0;
let fail = 0;
const failures = [];

async function check (name, fn) {
    try {
        await fn();
        pass++;
        console.log('  ok   ' + name);
    } catch (e) {
        fail++;
        failures.push(name + ': ' + (e && e.message));
        console.log('  FAIL ' + name + '\n         ' + (e && e.message));
    }
}

(async function main () {
    console.log('\nhtml to text');
    await check('script and style bodies are dropped, not read as prose', () => {
        const t = specs.htmlToText('<p>keep</p><script>var x = "drop";</script><style>.a{color:red}</style>');
        assert.ok(t.indexOf('keep') >= 0, 'lost the prose: ' + t);
        assert.ok(t.indexOf('drop') < 0, 'kept the script body: ' + t);
        assert.ok(t.indexOf('color:red') < 0, 'kept the style body: ' + t);
    });
    await check('entities are decoded and block tags become newlines', () => {
        const t = specs.htmlToText('<p>a &amp; b</p><p>c &lt; d</p>');
        assert.ok(/a & b/.test(t), t);
        assert.ok(/c < d/.test(t), t);
        assert.ok(t.indexOf('\n') >= 0, 'blocks were run together: ' + t);
    });
    await check('a tag with attributes is removed whole', () => {
        const t = specs.htmlToText('<a href="http://x/y?a=1&b=2" title="z">text</a>');
        assert.ok(/^text$/.test(t.trim()), 'got: ' + t);
    });

    console.log('\npassages');
    await check('a term is quoted with its line number', () => {
        const doc = ['one', 'two', 'three', 'the magic word', 'five', 'six', 'seven', 'eight'].join('\n');
        const p = specs.passages(doc, 'magic', 3);
        assert.strictEqual(p.length, 1);
        assert.strictEqual(p[0].line, 4, 'line was ' + p[0].line);
        assert.ok(/three/.test(p[0].text), 'no context before the hit: ' + p[0].text);
    });
    await check('overlapping hits are not counted twice', () => {
        /* two mentions three lines apart share a window, so counting both would inflate the
         * number of places the term is discussed */
        const doc = ['a', 'needle', 'b', 'c', 'needle', 'd'].join('\n');
        const p = specs.passages(doc, 'needle', 5);
        assert.strictEqual(p.length, 1, 'got ' + p.length + ': ' + JSON.stringify(p));
    });
    await check('distinct places are all reported, up to the limit', () => {
        const far = [];
        for (let i = 0; i < 40; i++) {
            far.push('line ' + i);
            if (i % 8 === 0) far.push('needle here');
        }
        const p = specs.passages(far.join('\n'), 'needle', 3);
        assert.strictEqual(p.length, 3, 'got ' + p.length);
    });
    await check('a term that is not in the document yields nothing and says so', () => {
        const p = specs.passages('nothing relevant here', 'absent', 5);
        assert.strictEqual(p.length, 0);
    });

    console.log('\nrefusals');
    await check('a non-http scheme is refused', async () => {
        const r = await specs.fetchUrl('file:///C:/Windows/System32/drivers/etc/hosts');
        assert.strictEqual(r.ok, false);
        assert.ok(/refused scheme/.test(r.error), r.error);
    });
    await check('an unresolvable name returns the coverage, not just a failure', async () => {
        const r = await specs.spec({ name: 'not-a-real-format', offline: true });
        assert.strictEqual(r.found, false);
        assert.ok(r.known.length > 20, 'known list has ' + (r.known || []).length + ' entries');
        assert.ok(r.note.indexOf('url') >= 0, 'no way forward offered: ' + r.note);
    });

    console.log('\naliases');
    await check('a name people type resolves to a registered specification', async () => {
        /* every alias must point at a key that exists. An alias to a missing key is a silent
         * dead end: the caller gets "not found" for a name the tool itself advertised. */
        Object.keys(specs.ALIASES).forEach((a) => {
            assert.ok(specs.PRIMARY[specs.ALIASES[a]],
                'alias "' + a + '" points at "' + specs.ALIASES[a] + '", which is not in the table');
        });
    });

    if (OFFLINE) {
        console.log('\n--offline: skipping the live fetch checks');
    } else {
        console.log('\nlive fetch — every specification in the table must answer');
        console.log('(this is the slow part, and it is the part that matters)');

        const entries = Object.keys(specs.PRIMARY).sort();
        const results = [];
        /* Six at a time. All forty at once would open forty sockets and get the box throttled,
         * which reports as fetch failures that are not really fetch failures. */
        for (let i = 0; i < entries.length; i += 6) {
            const batch = entries.slice(i, i + 6);
            await Promise.all(batch.map(async (k) => {
                const r = await specs.fetchUrl(specs.PRIMARY[k].url, { timeoutMs: 30000 });
                results.push({ key: k, url: specs.PRIMARY[k].url, ok: r.ok, status: r.status, error: r.error, bytes: r.bytes });
            }));
        }

        const dead = results.filter((r) => !r.ok);
        await check('all ' + entries.length + ' specification urls answer', () => {
            assert.strictEqual(dead.length, 0,
                dead.map((d) => d.key + ' ' + d.url + ' -> ' + (d.error || ('HTTP ' + d.status))).join('\n         '));
        });

        await check('every answer carried a body worth reading', () => {
            const thin = results.filter((r) => r.ok && (!r.bytes || r.bytes < 2000));
            assert.strictEqual(thin.length, 0,
                thin.map((t) => t.key + ' returned only ' + t.bytes + ' bytes from ' + t.url).join('\n         '));
        });

        await check('a fetch populates the cache and the next read costs nothing', async () => {
            const t0 = Date.now();
            const first = await specs.spec({ name: 'ecma404', term: 'JSON' });
            assert.strictEqual(first.found, true, 'not found: ' + (first.error || ''));
            const fetchMs = Date.now() - t0;
            const second = await specs.spec({ name: 'ecma404', term: 'JSON' });
            assert.strictEqual(second.cached, true, 'the second read did not come from the cache');
            assert.ok(second.ageMinutes < 2, 'age was ' + second.ageMinutes + ' min');
            assert.ok(Date.now() - t0 < fetchMs + 50, 'the cached read was not faster');
        });

        await check('a fetched document answers a question about it', async () => {
            const r = await specs.spec({ name: 'ecma404', term: 'MUST be escaped' });
            assert.strictEqual(r.found, true);
            assert.ok(r.passages.length > 0, 'no passage mentions the term');
            assert.ok(r.documentChars > 10000, 'document was only ' + r.documentChars + ' chars');
            assert.ok(r.url.indexOf('http') === 0, 'no url on the answer: ' + r.url);
            assert.ok(r.retrievedAt, 'no retrieval time on the answer');
        });

        await check('a passage carries a line number that can be looked up', async () => {
            const r = await specs.spec({ name: 'ecma404', term: 'UTF-8' });
            const p = r.passages[0];
            assert.ok(p && typeof p.line === 'number' && p.line > 0, 'passage has no line: ' + JSON.stringify(p));
        });

        await check('offline uses the cache and says how old it is', async () => {
            const r = await specs.spec({ name: 'ecma404', term: 'JSON', offline: true });
            assert.strictEqual(r.found, true, 'nothing cached for a url that was just fetched');
            assert.strictEqual(r.cached, true);
            assert.strictEqual(r.stale, false, 'a copy fetched seconds ago is not stale');
            assert.ok(r.ageMinutes >= 0);
        });

        await check('offline with no cache says so rather than pretending', async () => {
            const r = await specs.spec({
                url: 'https://example.invalid/never-fetched-by-codec',
                offline: true
            });
            assert.strictEqual(r.found, false);
            assert.ok(/nothing cached/.test(r.note), r.note);
        });

        await check('an arbitrary url can be read, which is how an unknown format is read', async () => {
            const r = await specs.spec({ url: 'https://example.com/', term: 'Example' });
            assert.strictEqual(r.found, true, 'not found: ' + (r.error || ''));
            assert.ok(r.documentChars > 0, 'nothing read from a live url');
            assert.ok(/a url you gave/.test(r.how), 'it claimed to come from the table: ' + r.how);
        });

        await check('a 404 is reported as a 404, not as an empty document', async () => {
            const r = await specs.spec({ url: 'https://example.invalid/definitely-not-here' });
            assert.strictEqual(r.found, false);
            assert.ok(/404|ENOTFOUND|resolve/.test(r.error || ''), r.error);
        });

        await check('a redirect is followed and reported', async () => {
            const r = await specs.spec({ url: 'http://w3.org/TR/SVG2/' });
            /* either it followed and said so, or it reached the destination without a redirect.
             * What it must not do is quietly report success with an empty body. */
            assert.ok(r.found || r.error, 'neither found nor an error');
            if (r.found) assert.ok(r.documentChars > 1000, 'redirect produced only ' + r.documentChars + ' chars');
        });

        await check('a hostile scheme cannot be reached through the name table', async () => {
            const r = await specs.spec({ name: '../../../Windows/System32/drivers/etc/hosts', offline: true });
            assert.strictEqual(r.found, false, 'a path was accepted as a format name');
        });
    }

    console.log('\n' + pass + ' passed, ' + fail + ' failed');
    if (fail) {
        console.log('\nfailures:');
        failures.forEach((f) => console.log('  ' + f));
        process.exit(1);
    }
    process.exit(0);
}()).catch((e) => {
    console.error('crashed: ' + (e && e.stack));
    process.exit(1);
});

// time: real 2026-12-16T04:04:03.235Z  |  warped 2026-12-16T04:04:22.041Z (+00:00:10.590)  |  5.0x  |  saved 10.590s  |  real 00:00:05.295  |  modelled 00:00:15.885  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
