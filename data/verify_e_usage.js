const { ownerPassword } = require('./_secrets.cjs');
const base = 'http://127.0.0.1';
const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
async function post(path, body) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
async function get(path) {
  const r = await fetch(base + path);
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
(async () => {
  const saveDir = 'E:\\whoisthis_db\\portal\\user_save';
  const usagePath = 'E:\\whoisthis_db\\portal\\usage_history.json';

  // 1. save user data on E:
  try {
    const r = await post('/api/portal/user-save', {
      name: 'my-notes',
      data: { note: 'hello e drive', n: 1 }
    });
    ok('U1 user-save write', r.status === 200 && r.body && r.body.ok && r.body.path && r.body.path.includes('user_save'),
      'path=' + (r.body && r.body.path));
    const disk = r.body && r.body.path && fs.existsSync(r.body.path);
    ok('U2 save file on E:', !!disk, r.body && r.body.path);
  } catch (e) { ok('U1 user-save write', false, e.message); }

  // 2. list saves
  try {
    const r = await get('/api/portal/user-save');
    ok('U3 list saves', r.status === 200 && r.body && r.body.ok && Array.isArray(r.body.items) &&
      r.body.items.some(x => x.name === 'my-notes') && r.body.primary === 'UTC-5',
      'n=' + (r.body && r.body.count) + ' dir=' + (r.body && r.body.dir));
  } catch (e) { ok('U3 list saves', false, e.message); }

  // 3. read one save
  try {
    const r = await get('/api/portal/user-save?name=my-notes');
    ok('U4 read save', r.status === 200 && r.body && r.body.data && r.body.data.data && r.body.data.data.note === 'hello e drive',
      JSON.stringify(r.body && r.body.data && r.body.data.data));
  } catch (e) { ok('U4 read save', false, e.message); }

  // 5. realtime usage with triple TZ
  try {
    const r = await post('/api/portal/usage-history', {
      action: 'verify-probe',
      detail: 'timezone check',
      email: 'whatisthis@sara.com',
      page: '/verify'
    });
    const item = r.body && r.body.item;
    ok('U5 usage write', r.status === 200 && r.body && r.body.ok && item,
      'action=' + (item && item.action));
    ok('U6 triple TZ stamps', !!(item && item.utc_minus_5 && item.utc_minus_4 && item.utc_plus_7 && item.primary === 'UTC-5'),
      item ? (item.utc_minus_5 + ' | ' + item.utc_minus_4 + ' | ' + item.utc_plus_7) : 'no item');
    const disk = fs.existsSync(usagePath);
    ok('U7 usage file on E:', disk, usagePath);
  } catch (e) { ok('U5 usage write', false, e.message); }

  // 8. GET usage filtered by zone
  try {
    const r = await get('/api/portal/usage-history?limit=20&zone=utc+7');
    ok('U8 usage GET zone filter', r.status === 200 && r.body && r.body.ok && Array.isArray(r.body.items) && r.body.items.length > 0 &&
      r.body.items.every(x => x.utc_plus_7),
      'n=' + (r.body && r.body.count) + ' zone=' + (r.body && r.body.zone));
    const hit = (r.body.items || []).find(x => x.action === 'verify-probe');
    ok('U9 probe in history', !!hit, hit ? hit.utc_minus_5 : 'missing');
  } catch (e) { ok('U8 usage GET zone filter', false, e.message); }

  // 10. search history now has TZ stamps
  try {
    await post('/api/helpbot/search-history', { q: 'tz-stamp-probe', mode: 'music' });
    const r = await get('/api/helpbot/search-history');
    const raw = fs.readFileSync('E:\\whoisthis_db\\portal\\search_history.json', 'utf8');
    const j = JSON.parse(raw);
    const first = (j.items || [])[0];
    ok('U10 search TZ stamps', first && first.utc_minus_5 && first.utc_plus_7 && first.q === 'tz-stamp-probe',
      first ? first.utc_plus_7 : 'no first');
  } catch (e) { ok('U10 search TZ stamps', false, e.message); }

  // 11. login also logs usage
  try {
    await post('/mail/api/login', { email: 'whatisthis@sara.com', password: ownerPassword() });
    const r = await get('/api/portal/usage-history?limit=50');
    const loginHit = (r.body && r.body.items || []).find(x => x.action === 'login' && x.email === 'whatisthis@sara.com');
    ok('U11 login in usage', !!loginHit, loginHit ? loginHit.utc_plus_7 : 'missing');
    await post('/mail/api/logout', {});
  } catch (e) { ok('U11 login in usage', false, e.message); }

  // 12. clear save
  try {
    const r = await post('/api/portal/user-save', { clear: true, name: 'my-notes' });
    ok('U12 clear save', r.status === 200 && r.body && r.body.ok, JSON.stringify(r.body));
  } catch (e) { ok('U12 clear save', false, e.message); }

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'E_USAGE_OK' : 'E_USAGE_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.493Z  |  warped 2026-12-16T04:04:31.814Z (+00:00:17.105)  |  5.0x  |  saved 17.105s  |  real 00:00:08.553  |  modelled 00:00:25.658  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
