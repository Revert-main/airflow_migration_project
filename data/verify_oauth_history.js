const { ownerPassword } = require('./_secrets.cjs');
const base = 'http://127.0.0.1';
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
  return { status: r.status, body: j, headers: r.headers };
}
(async () => {
  const fs = require('fs');
  const histPath = 'E:\\whoisthis_db\\portal\\login_history.json';

  try {
    const r = await post('/mail/api/login', { email: 'whatisthis@sara.com', password: ownerPassword() });
    const session = (r.body && r.body.session) || '';
    ok('H1 login ok', r.status === 200 && !!session, 'email=' + (r.body && r.body.email));
    const disk = fs.existsSync(histPath);
    let items = [];
    if (disk) {
      const j = JSON.parse(fs.readFileSync(histPath, 'utf8'));
      items = j.items || [];
    }
    const hit = items.find(x => x.email === 'whatisthis@sara.com' && x.method === 'password' && x.status === 'ok');
    ok('H2 history on E:', disk && !!hit, 'path=' + histPath + ' n=' + items.length);

    const h = await get('/mail/api/login-history?limit=20');
    ok('H3 history API', h.status === 200 && h.body && h.body.ok && Array.isArray(h.body.items) && h.body.items.length > 0,
      'count=' + (h.body && h.body.count) + ' path=' + (h.body && h.body.path));

    const s = await get('/mail/api/oauth/status');
    ok('H4 oauth status 410 removed', s.status === 410, 'HTTP ' + s.status);

    const g = await fetch(base + '/mail/oauth/google', { redirect: 'manual' });
    ok('H5 google oauth 410', g.status === 410, 'HTTP ' + g.status);

    const m = await fetch(base + '/mail/oauth/microsoft', { redirect: 'manual' });
    ok('H6 microsoft oauth 410', m.status === 410, 'HTTP ' + m.status);

    await post('/mail/api/login', { email: 'whatisthis@sara.com', password: 'bad' });
    const h2 = await get('/mail/api/login-history?limit=50');
    const failHit = (h2.body && h2.body.items || []).find(x => x.status === 'fail');
    ok('H7 fail logged', !!failHit, 'err=' + (failHit && failHit.error));

    const mailHtml = await (await fetch(base + '/mail')).text();
    ok('H8 mail create UI no oauth', mailHtml.includes('create @sara.com') && !mailHtml.includes('btnGoogle') && !mailHtml.includes('/mail/oauth/google'),
      'len=' + mailHtml.length);

    const home = await (await fetch(base + '/')).text();
    ok('H9 home create @sara.com', home.includes('create @sara.com') && !home.includes('btnOutlook') && home.includes('/mail#create'),
      'len=' + home.length);

    ok('H10 oauth_config.json', fs.existsSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\oauth_config.json'));

    const regHist = await get('/mail/api/create-history?limit=5');
    ok('H11 create-history API', regHist.status === 200 && regHist.body && regHist.body.ok && regHist.body.path && regHist.body.path.includes('E:'),
      'path=' + (regHist.body && regHist.body.path));

    await post('/mail/api/logout', {});
  } catch (e) {
    ok('H1 login ok', false, e.message);
  }

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'OAUTH_HISTORY_OK' : 'OAUTH_HISTORY_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.542Z  |  warped 2026-12-16T04:04:31.963Z (+00:00:17.205)  |  5.0x  |  saved 17.205s  |  real 00:00:08.602  |  modelled 00:00:25.807  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
