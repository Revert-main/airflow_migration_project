'use strict';
const http = require('node:http');
function req(path, method, body) {
  return new Promise((resolve) => {
    const data = body ? JSON.stringify(body) : null;
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: method || 'GET',
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {}
    }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, b }));
    });
    r.on('error', (e) => resolve({ s: 0, b: e.message }));
    r.setTimeout(30000, () => r.destroy(new Error('timeout')));
    if (data) r.write(data);
    r.end();
  });
}
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}
(async () => {
  const page = await req('/whoisthis');
  ok('GET /whoisthis 200', page.s === 200, 'status=' + page.s);
  const need = [
    ['mixBtn', 'id="mixBtn"'],
    ['mixQueue', 'id="mixQueue"'],
    ['startMixFromUi', 'function startMixFromUi'],
    ['startMix', 'async function startMix'],
    ['mixAdvance', 'async function mixAdvance'],
    ['mixPlayAt', 'async function mixPlayAt'],
    ['extendMix', 'async function extendMix'],
    ['mixShuffle', 'function mixShuffle'],
    ['exitMix', 'function exitMix'],
    ['fetchMixItems', 'async function fetchMixItems'],
    ['mixNormalize', 'function mixNormalize'],
    ['renderMixQueue', 'function renderMixQueue'],
    ['music/mix endpoint', '/api/whoisthis/music/mix'],
    ['onTrackEnded mix', 'if (mixMode && mixQueue.length)'],
    ['playNext mix priority', 'mix queue has priority'],
    ['css mix-bar', '.mix-bar'],
    ['css mixQueue', '#mixQueue.on'],
    ['css mode-mix', '#autoBadge.mode-mix'],
    ['mix badge text', 'mode-mix'],
    ['boot mix restore', 'bootMix'],
    ['whoMix storage', 'whoMix'],
    ['mix shuffle btn', 'mixShuffle()'],
    ['mix extend btn', 'extendMix(true)'],
    ['mix exit btn', 'exitMix()'],
  ];
  for (const [n, s] of need) ok(n, page.b.indexOf(s) !== -1);

  const api = await req('/api/whoisthis/music/mix?seed=lofi&limit=8');
  ok('GET music/mix 200', api.s === 200, 'status=' + api.s);
  let d = {};
  try { d = JSON.parse(api.b); } catch (e) { ok('mix json', false, e.message); }
  ok('mix ok flag', d.ok === true);
  ok('mix skill', d.skill === 'music-mix', 'skill=' + d.skill);
  ok('mix has items', Array.isArray(d.items), 'n=' + (d.items && d.items.length));
  ok('mix count field', typeof d.count === 'number', 'count=' + d.count);
  ok('mix reason', typeof d.reason === 'string' && d.reason.length > 0, 'reason=' + d.reason);

  const page2 = await req('/whoisthis');
  ok('page still 200 after api', page2.s === 200, 'status=' + page2.s);
  console.log(pass + '/' + (pass + fail) + (fail ? ' MIX_FAIL' : ' MIX_OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.590Z  |  warped 2026-12-16T04:04:32.106Z (+00:00:17.300)  |  5.0x  |  saved 17.300s  |  real 00:00:08.650  |  modelled 00:00:25.950  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
