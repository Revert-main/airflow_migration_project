const base = 'http://127.0.0.1';
let fail = 0;
let pass = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
async function jget(path, opts) {
  const r = await fetch(base + path, opts);
  let body = null;
  try { body = await r.json(); } catch (e) { body = null; }
  return { status: r.status, body, raw: r };
}
async function getText(path, opts) {
  const r = await fetch(base + path, opts);
  const t = await r.text();
  return { status: r.status, text: t, headers: r.headers };
}
async function post(path, body, opts) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {}),
    ...(opts || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
(async () => {
  // ---- A. core server ----
  try { const r = await fetch(base + '/api/whoisthis/status'); ok('A1 status', r.status === 200, 'HTTP ' + r.status); }
  catch (e) { ok('A1 status', false, e.message); }

  try { const t = await getText('/helpbot.js'); ok('A2 helpbot.js', t.status === 200 && t.text.includes('helpBotRoot') && t.text.includes('hydrateRemoteState'), 'len=' + t.text.length); }
  catch (e) { ok('A2 helpbot.js', false, e.message); }

  try { const t = await getText('/hub'); ok('A3 inject hub', t.status === 200 && t.text.includes('/helpbot.js') && t.text.includes('tokPaste'), 'len=' + t.text.length); }
  catch (e) { ok('A3 inject hub', false, e.message); }

  try { const t = await getText('/tools'); ok('A4 inject tools', t.status === 200 && t.text.includes('/helpbot.js'), 'HTTP ' + t.status); }
  catch (e) { ok('A4 inject tools', false, e.message); }

  try { const t = await getText('/'); ok('A5 home /', t.status === 200 && t.text.length > 100, 'len=' + t.text.length); }
  catch (e) { ok('A5 home /', false, e.message); }

  // ---- B. auth / token ----
  try { const r = await fetch(base + '/create-token'); ok('B1 create-token page', r.status === 200, 'HTTP ' + r.status); }
  catch (e) { ok('B1 create-token page', false, e.message); }

  try {
    const r = await fetch(base + '/create-token', { headers: { 'X-Forwarded-For': '203.0.113.99' } });
    ok('B2 privateOnly 403 public', r.status === 403, 'HTTP ' + r.status);
  } catch (e) { ok('B2 privateOnly 403 public', false, e.message); }

  try {
    const r = await fetch(base + '/tools', { headers: { 'X-Forwarded-For': '203.0.113.98' } });
    ok('B3 fileAuth 401 public', r.status === 401, 'HTTP ' + r.status);
  } catch (e) { ok('B3 fileAuth 401 public', false, e.message); }

  let minted = '';
  try {
    const r = await post('/token/new', { name: 'audit-live' });
    minted = (r.body && r.body.token) || '';
    ok('B4 mint token', r.status === 200 && /^sara-/.test(minted), minted.slice(0, 14));
  } catch (e) { ok('B4 mint token', false, e.message); }

  try {
    const r = await fetch(base + '/tools?token=' + encodeURIComponent(minted), { headers: { 'X-Forwarded-For': '203.0.113.97' } });
    ok('B5 public+token 200', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('B5 public+token 200', false, e.message); }

  try { const r = await fetch(base + '/tools'); ok('B6 LAN free', r.status === 200, 'HTTP ' + r.status); }
  catch (e) { ok('B6 LAN free', false, e.message); }

  // ---- C. whoisthis page + forms/voices ----
  try {
    const t = await getText('/whoisthis');
    const forms = (t.text.match(/'form-[a-z]+'/g) || []).length;
    ok('C1 whoisthis page', t.status === 200 && forms >= 18 && t.text.includes('voicePick') && t.text.includes('FORM_QUIPS'),
      'HTTP ' + t.status + ' forms=' + forms + ' len=' + t.text.length);
  } catch (e) { ok('C1 whoisthis page', false, e.message); }

  try {
    const r = await jget('/api/whoisthis/tts/voices');
    ok('C2 tts voices', r.status === 200 && r.body && r.body.ok && (r.body.voices || []).length >= 8,
      'n=' + (r.body && r.body.voices && r.body.voices.length));
  } catch (e) { ok('C2 tts voices', false, e.message); }

  try {
    const r = await fetch(base + '/api/whoisthis/tts?text=' + encodeURIComponent('ทดสอบ') + '&voice=th-TH-PremwadeeNeural&rate=-8%25&pitch=%2B12Hz');
    const buf = Buffer.from(await r.arrayBuffer());
    ok('C3 tts synth', r.status === 200 && buf.length > 32,
      'HTTP ' + r.status + ' bytes=' + buf.length + ' rate=' + r.headers.get('x-tts-rate'));
  } catch (e) { ok('C3 tts synth', false, e.message); }

  try {
    const r = await post('/api/whoisthis/chat', { message: '--bot', page: '/whoisthis', title: 'WhoisThis' });
    const reply = String((r.body && (r.body.reply || r.body.response)) || '');
    ok('C4 chat --bot', r.status === 200 && /18|slime|ninja/.test(reply), 'cmd=' + (r.body && r.body.cmd));
  } catch (e) { ok('C4 chat --bot', false, e.message); }

  try {
    const r = await post('/api/whoisthis/chat', { message: 'help', page: '/hub', title: 'HOME' });
    const reply = String((r.body && (r.body.reply || r.body.response)) || '');
    ok('C5 chat help', r.status === 200 && /commands|help/i.test(reply), 'cmd=' + (r.body && r.body.cmd));
  } catch (e) { ok('C5 chat help', false, e.message); }

  try {
    const r = await post('/api/whoisthis/chat', { message: 'open system', page: '/whoisthis', title: 'WhoisThis' });
    ok('C6 chat open', r.status === 200 && r.body && r.body.open === '/system', 'open=' + (r.body && r.body.open));
  } catch (e) { ok('C6 chat open', false, e.message); }

  // ---- D. helpbot knowledge ----
  try {
    const r = await jget('/api/helpbot/knowledge?force=1');
    ok('D1 knowledge', r.status === 200 && r.body && r.body.ok && r.body.counts && r.body.counts.pages >= 20,
      'pages=' + (r.body && r.body.counts && r.body.counts.pages));
  } catch (e) { ok('D1 knowledge', false, e.message); }

  try {
    const r = await jget('/api/helpbot/search?q=hub');
    ok('D2 search hub', r.status === 200 && r.body && r.body.ok && (r.body.hits || []).length > 0,
      'hits=' + (r.body && r.body.hits && r.body.hits.length));
  } catch (e) { ok('D2 search hub', false, e.message); }

  try {
    const r = await post('/api/helpbot/learn', {});
    ok('D3 learn rebuild', r.status === 200 && r.body && r.body.ok, JSON.stringify(r.body && r.body.counts));
  } catch (e) { ok('D3 learn rebuild', false, e.message); }

  // ---- E. E: portal memory ----
  try {
    const w = await post('/api/helpbot/music-state', { state: { id: 'audit-e', title: 'AUDIT', pos: 1, vol: 80, muted: false, playing: false, idx: 0, q: [], t: Date.now() } });
    const r = await jget('/api/helpbot/music-state');
    const fs = require('fs');
    const disk = fs.existsSync('E:/whoisthis_db/portal/music_state.json');
    ok('E1 music-state E:', w.status === 200 && r.status === 200 && disk,
      'w=' + (w.body && w.body.ok) + ' disk=' + disk + ' id=' + (r.body && r.body.state && r.body.state.id));
  } catch (e) { ok('E1 music-state E:', false, e.message); }

  try {
    const w = await post('/api/helpbot/prefs', { theme: 'audit' });
    const r = await jget('/api/helpbot/prefs');
    ok('E2 prefs E:', w.status === 200 && r.status === 200 && r.body && r.body.prefs && r.body.prefs.theme === 'audit',
      'path=' + (r.body && r.body.path));
  } catch (e) { ok('E2 prefs E:', false, e.message); }

  try {
    const w = await post('/api/helpbot/search-history', { q: 'audit-query-xyz', mode: 'music' });
    const r = await jget('/api/helpbot/search-history');
    const hist = (r.body && r.body.history) || [];
    ok('E3 search-history E:', w.status === 200 && Array.isArray(hist) && hist.indexOf('audit-query-xyz') !== -1,
      'n=' + hist.length + ' type=' + (Array.isArray(hist) ? 'array' : typeof hist));
  } catch (e) { ok('E3 search-history E:', false, e.message); }

  try {
    const t = await getText('/helpbot.js');
    ok('E4 helpbot markers', t.status === 200 &&
      t.text.includes('refillQueueSameGenre') && t.text.includes('hydrateSearchHistory') &&
      t.text.includes('hbScrollRail') && t.text.includes('playNextTrack'),
      'len=' + t.text.length);
  } catch (e) { ok('E4 helpbot markers', false, e.message); }

  // ---- F. core app routes (all should 200 on LAN) ----
  const routes = [
    '/hub', '/tools', '/system', '/ide', '/bot', '/mail', '/chat', '/gs', '/files',
    '/memory', '/tododata', '/estore', '/time', '/photo', '/mode-chat', '/whoisthis',
    '/whatisthis', '/codegallery', '/botflow', '/ftp', '/dev', '/create-token'
  ];
  let rOk = 0, rBad = [];
  for (const p of routes) {
    try {
      const r = await fetch(base + p);
      if (r.status === 200) rOk++; else rBad.push(p + '=' + r.status);
    } catch (e) { rBad.push(p + '=ERR'); }
  }
  ok('F1 all app routes', rOk === routes.length, 'hit=' + rOk + '/' + routes.length + (rBad.length ? ' bad=' + rBad.join(',') : ''));

  // ---- G. privateOnly routes ----
  const priv = ['/codex', '/lex', '/binary'];
  let pOk = 0, pBad = [];
  for (const p of priv) {
    try {
      const r = await fetch(base + p);
      if (r.status === 200) pOk++; else pBad.push(p + '=' + r.status);
    } catch (e) { pBad.push(p + '=ERR'); }
  }
  ok('G1 privateOnly LAN', pOk === priv.length, 'hit=' + pOk + '/' + priv.length + (pBad.length ? ' bad=' + pBad.join(',') : ''));

  // ---- H. portal HTML token pages under public simulation ----
  const tokenPages = ['/ide', '/bot', '/mail', '/system', '/gs', '/files', '/memory', '/chat', '/tools'];
  let tOk = 0, tBad = [];
  for (const p of tokenPages) {
    try {
      const r = await fetch(base + p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(minted),
        { headers: { 'X-Forwarded-For': '203.0.113.96' } });
      if (r.status === 200) tOk++; else tBad.push(p + '=' + r.status);
    } catch (e) { tBad.push(p + '=ERR'); }
  }
  ok('H1 token pages public', tOk === tokenPages.length, 'hit=' + tOk + '/' + tokenPages.length + (tBad.length ? ' bad=' + tBad.join(',') : ''));

  // ---- I. revoke cleanup ----
  try {
    const r = await post('/token/revoke', { token: minted });
    ok('I1 revoke audit token', r.status === 200 && r.body && r.body.ok, JSON.stringify(r.body));
  } catch (e) { ok('I1 revoke audit token', false, e.message); }

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'EVERYTHING_OK' : 'FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:04.472Z  |  warped 2026-12-16T04:04:25.751Z (+00:00:13.063)  |  5.0x  |  saved 13.063s  |  real 00:00:06.532  |  modelled 00:00:19.595  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
