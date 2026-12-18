const base = 'http://127.0.0.1';
let fail = 0;
function ok(name, cond, extra) {
  if (cond) console.log('PASS ' + name + (extra ? ' · ' + extra : ''));
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
(async () => {
  // 1 create-token page LAN
  try {
    const r = await fetch(base + '/create-token');
    const t = await r.text();
    ok('GET /create-token', r.status === 200 && t.includes('CREATE WEB TOKEN') && t.includes('/token/new'),
      'HTTP ' + r.status + ' len=' + t.length);
  } catch (e) { ok('GET /create-token', false, e.message); }

  // 2 token list
  try {
    const r = await fetch(base + '/token/list');
    const j = await r.json();
    ok('GET /token/list', r.status === 200 && Array.isArray(j.tokens) && j.count >= 1,
      'count=' + j.count);
  } catch (e) { ok('GET /token/list', false, e.message); }

  // 3 create token
  let minted = '';
  try {
    const r = await fetch(base + '/token/new', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'verify-token-live' })
    });
    const j = await r.json();
    minted = j.token || '';
    ok('POST /token/new', r.status === 200 && j.ok && /^sara-/.test(minted),
      'token=' + minted.slice(0, 12) + '… name=' + j.name);
  } catch (e) { ok('POST /token/new', false, e.message); }

  // 4 check minted
  try {
    const r = await fetch(base + '/token/check?t=' + encodeURIComponent(minted));
    const j = await r.json();
    ok('GET /token/check', r.status === 200 && j.valid === true && j.name === 'verify-token-live',
      'name=' + j.name);
  } catch (e) { ok('GET /token/check', false, e.message); }

  // 5 check invalid
  try {
    const r = await fetch(base + '/token/check?t=sara-deadbeef');
    const j = await r.json();
    ok('check invalid', r.status === 200 && j.valid === false, 'reason=' + j.reason);
  } catch (e) { ok('check invalid', false, e.message); }

  // 6 privateOnly blocks public IP (simulate via X-Forwarded-For)
  try {
    const r = await fetch(base + '/create-token', {
      headers: { 'X-Forwarded-For': '203.0.113.50' }
    });
    ok('privateOnly public 403', r.status === 403, 'HTTP ' + r.status);
  } catch (e) { ok('privateOnly public 403', false, e.message); }

  // 7 fileAuth public without token → 401
  try {
    const r = await fetch(base + '/tools', {
      headers: { 'X-Forwarded-For': '203.0.113.51' }
    });
    const text = await r.text();
    ok('fileAuth public no-token 401', r.status === 401 && text.includes('token required'),
      'HTTP ' + r.status);
  } catch (e) { ok('fileAuth public no-token 401', false, e.message); }

  // 8 fileAuth public with valid token → 200
  try {
    const r = await fetch(base + '/tools?token=' + encodeURIComponent(minted), {
      headers: { 'X-Forwarded-For': '203.0.113.52' }
    });
    ok('fileAuth public with-token 200', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('fileAuth public with-token 200', false, e.message); }

  // 9 fileAuth public with invalid token → 401
  try {
    const r = await fetch(base + '/tools?token=sara-nope', {
      headers: { 'X-Forwarded-For': '203.0.113.53' }
    });
    ok('fileAuth public bad-token 401', r.status === 401, 'HTTP ' + r.status);
  } catch (e) { ok('fileAuth public bad-token 401', false, e.message); }

  // 10 LAN free (no token) still works — original free purpose
  try {
    const r = await fetch(base + '/tools');
    ok('LAN free /tools', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('LAN free /tools', false, e.message); }

  // 11 hub has paste UI
  try {
    const r = await fetch(base + '/hub');
    const t = await r.text();
    ok('hub paste UI', r.status === 200 && t.includes('tokPaste') && t.includes('USE TOKEN') && t.includes('/create-token'),
      'HTTP ' + r.status);
  } catch (e) { ok('hub paste UI', false, e.message); }

  // 12 pages accept ?token= (initToken present on token pages)
  try {
    const pages = ['/tools', '/ide', '/bot', '/mail', '/system', '/gs', '/files', '/memory', '/chat'];
    let hit = 0;
    let bad = [];
    for (const p of pages) {
      const r = await fetch(base + p + (p.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(minted),
        { headers: { 'X-Forwarded-For': '203.0.113.54' } });
      if (r.status === 200) hit++; else bad.push(p + '=' + r.status);
    }
    ok('token pages accept ?token=', hit === pages.length, 'hit=' + hit + '/' + pages.length + (bad.length ? ' bad=' + bad.join(',') : ''));
  } catch (e) { ok('token pages accept ?token=', false, e.message); }

  // 13 revoke minted
  try {
    const r = await fetch(base + '/token/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token: minted })
    });
    const j = await r.json();
    ok('POST /token/revoke', r.status === 200 && j.ok, JSON.stringify(j));
  } catch (e) { ok('POST /token/revoke', false, e.message); }

  // 14 revoked token rejected
  try {
    const r = await fetch(base + '/tools?token=' + encodeURIComponent(minted), {
      headers: { 'X-Forwarded-For': '203.0.113.55' }
    });
    ok('revoked rejected', r.status === 401, 'HTTP ' + r.status);
  } catch (e) { ok('revoked rejected', false, e.message); }

  // 15 create-token still LAN-ok after privateOnly
  try {
    const r = await fetch(base + '/create-token');
    ok('create-token LAN still 200', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('create-token LAN still 200', false, e.message); }

  // 16 sqlAuth still free on LAN
  try {
    const r = await fetch(base + '/sql/exec', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: 'SELECT 1 AS n' })
    });
    ok('sql LAN free', r.status === 200 || r.status === 400, 'HTTP ' + r.status);
  } catch (e) { ok('sql LAN free', false, e.message); }

  console.log(fail === 0 ? 'EVERYTHING_OK' : 'FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.574Z  |  warped 2026-12-16T04:04:32.060Z (+00:00:17.270)  |  5.0x  |  saved 17.270s  |  real 00:00:08.634  |  modelled 00:00:25.904  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
