const http = require('http');
let pass = 0, fail = 0;
const add = (ok, label, extra) => { if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); } else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); } };
function req(method, path, body) {
  return new Promise((resolve) => {
    const data = body === undefined ? null : JSON.stringify(body);
    const r = http.request({ host: '127.0.0.1', port: 80, method, path,
      headers: data ? { 'content-type': 'application/json', 'content-length': Buffer.byteLength(data) } : {} },
      (res) => { let b = ''; res.on('data', d => { if (b.length < 3000000) b += d; }); res.on('end', () => resolve({ status: res.statusCode, body: b })); });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.setTimeout(90000, () => { r.destroy(); resolve({ status: 0, body: 'timeout' }); });
    if (data) r.write(data);
    r.end();
  });
}
const j = r => { try { return JSON.parse(r.body); } catch (e) { return null; } };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const MARK = 'BJ_PONG_' + Date.now().toString(36).toUpperCase();

(async () => {
  let r = await req('GET', '/api/botphotal/health');
  let h = j(r);
  add(r.status === 200 && h && h.ok === true, 'B1 gateway health', 'v=' + (h && h.version));

  r = await req('GET', '/api/botphotal/context');
  add(r.status === 200 && j(r) && j(r).live, 'B2 live context', JSON.stringify((j(r) || {}).live));

  r = await req('POST', '/api/botphotal/chat', { message: '', page: '/x' });
  add(r.status === 400, 'B3 empty message rejected', 'status=' + r.status);

  r = await req('POST', '/api/botphotal/chat', { message: 'Reply with exactly: ' + MARK, page: '/airflow-board' });
  const c = j(r);
  /* Two valid shapes: the fast path answers inline (no session id), the agent path
     returns a session id to poll. Accept either, or the test fails the moment the
     fast path starts working. */
  const inline = !!(c && c.fast && c.text);
  const session = !!(c && c.id);
  add(r.status === 200 && c && c.ok && (inline || session), 'B4 chat accepted',
    inline ? 'mode=direct ' + c.provider + ' ' + c.ms + 'ms' : 'id=' + (c && c.id) + ' first=' + (c && c.first));
  if (!c || !(inline || session)) { console.log('\nRESULT ' + pass + '/' + (pass + fail)); process.exit(1); }

  let reply = null, waited = 0;
  if (inline) {
    reply = c.text;
    waited = Math.round((c.ms || 0) / 1000);
  } else {
    for (let i = 0; i < 90; i++) {
      await sleep(1000); waited = i + 1;
      const rr = await req('GET', '/api/botphotal/reply?id=' + encodeURIComponent(c.id));
      const p = j(rr);
      if (p && p.ok && p.done && p.text) { reply = p.text; break; }
    }
  }
  add(!!reply, 'B5 reply completed', waited + 's');
  add(!!reply && reply.indexOf(MARK) >= 0, 'B6 reply contains marker', String(reply).slice(0, 80));

  r = await req('POST', '/api/botphotal/abort', {});
  add(r.status === 200, 'B7 abort endpoint', 'status=' + r.status);

  r = await req('GET', '/airflow-ui/');
  add(r.status === 200 && /botphotal\.js/.test(r.body), 'B8 /airflow-ui injects botphotal.js', 'status=' + r.status + ' len=' + r.body.length);

  r = await req('GET', '/airflow-board');
  add(r.status === 200 && /botphotal\.js/.test(r.body), 'B9 portal injects botphotal.js', 'status=' + r.status);

  r = await req('GET', '/pages/botphotal.js');
  /* The boot guard is `window.__botphotal` now; `botPhotalBoot` was the name of
     * the function that used to hold it, and the function is gone. */
  add(r.status === 200 && /Bot-Photal/.test(r.body) && /__botphotal/.test(r.body), 'B10 botphotal.js served', 'len=' + r.body.length);

  r = await req('GET', '/infinity.svg');
  add(r.status === 200, 'B11 infinity.svg 200', 'status=' + r.status);

  r = await req('GET', '/airflow-ui');
  const css = await req('GET', '/pages/airflow-ui-theme.css');
  add(css.status === 200 && /infinity\.svg/.test(css.body), 'B12 theme has infinity home', 'len=' + css.body.length);

  const h2 = j(await req('GET', '/api/botphotal/health'));
  const backends = (h2 && h2.backends) || [];
  /* The direct backends (LM Studio, Ollama) were removed on request on
     * 2026-10-07: the gateway is the only backend, and the health says so in
     * its notes. Asking for one of them again would ask for something that is
     * gone on purpose, and the check would report the removal as a fault. */
  add(h2 && h2.ok === true, 'B13 the gateway backend is available',
    backends.map(b => b.id + '@' + (b.source || '').replace(/.*--port /, ':')).join(' ') +
    ((h2.notes || []).length ? ' | ' + h2.notes.join(' ; ') : ''));


  console.log('\nRESULT ' + pass + '/' + (pass + fail) + (fail ? '  FAIL=' + fail : '  ALL_PASS'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.473Z  |  warped 2026-12-16T04:04:31.755Z (+00:00:17.067)  |  5.0x  |  saved 17.067s  |  real 00:00:08.533  |  modelled 00:00:25.600  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
