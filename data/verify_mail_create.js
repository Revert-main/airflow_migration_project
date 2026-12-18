const base = 'http://127.0.0.1';
const fs = require('fs');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('PASS ' + name + (extra ? ' · ' + extra : '')); }
  else { fail++; console.log('FAIL ' + name + (extra ? ' · ' + extra : '')); }
}
async function post(path, body, headers) {
  const r = await fetch(base + path, {
    method: 'POST',
    headers: Object.assign({ 'Content-Type': 'application/json' }, headers || {}),
    body: JSON.stringify(body || {})
  });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
async function get(path, headers) {
  const r = await fetch(base + path, { headers: headers || {} });
  const text = await r.text();
  let j = null;
  try { j = JSON.parse(text); } catch (e) {}
  return { status: r.status, body: j, text };
}
(async () => {
  const stamp = Date.now().toString(36);
  const local = 'mc' + stamp;
  const email = local + '@sara.com';
  const handle = local;

  // C1 mail page has create form, no oauth
  try {
    const html = await (await fetch(base + '/mail')).text();
    ok('C1 create form present', html.includes('id="crLocal"') && html.includes('id="crPass"') && html.includes('id="crHandle"'));
    ok('C2 personal fields', html.includes('id="crFull"') && html.includes('id="crPhone"') && html.includes('id="crBio"') && html.includes('id="crAge"') && html.includes('id="crSchool"'));
    ok('C3 no Gmail/Outlook buttons', !html.includes('Login with Gmail') && !html.includes('Continue with Google') && !html.includes('btnCreateGoogle'));
    ok('C4 create-history + idchat link', html.includes('createHistBox') && html.includes('afterIdchat') && html.includes('/idchat'));
    ok('C5 E: path note', html.includes('E:\\whoisthis_db\\portal'));
  } catch (e) { ok('C1 create form present', false, e.message); }

  // C6 register @sara.com with full profile
  let session = '';
  let createdId = 0;
  try {
    const r = await post('/mail/api/register', {
      email,
      password: 'pass1234',
      display_name: 'Mail Create Test',
      full_name: 'ทดสอบ สร้างเมล',
      handle,
      phone: '0800000000',
      bio: 'verify create@sara.com',
      age: '15',
      school: 'Verify School'
    });
    session = (r.body && r.body.session) || '';
    createdId = Number((r.body && r.body.id) || 0);
    ok('C6 register @sara.com', r.status === 200 && r.body && r.body.ok && r.body.email === email && createdId > 0,
      'id=' + createdId + ' email=' + (r.body && r.body.email));
    ok('C7 returns handle + idchat', r.body && r.body.handle === handle && r.body.idchat && r.body.idchat.handle === handle,
      'handle=' + (r.body && r.body.handle));
    ok('C8 profile path on E:', r.body && r.body.profile_path && r.body.profile_path.includes('E:') && r.body.profile_path.includes('profiles'),
      'path=' + (r.body && r.body.profile_path));
    ok('C9 profile fields echo', r.body && r.body.profile && r.body.profile.full_name === 'ทดสอบ สร้างเมล' && r.body.profile.school === 'Verify School');
  } catch (e) { ok('C6 register @sara.com', false, e.message); }

  // C10 E: profile file exists
  try {
    const pf = 'E:\\whoisthis_db\\portal\\profiles\\' + email + '.json';
    ok('C10 profile file on E:', fs.existsSync(pf), 'path=' + pf);
    if (fs.existsSync(pf)) {
      const j = JSON.parse(fs.readFileSync(pf, 'utf8'));
      ok('C11 profile file content', j.id === createdId && j.handle === handle && j.email === email);
    } else ok('C11 profile file content', false, 'missing');
  } catch (e) { ok('C10 profile file on E:', false, e.message); }

  // C12 create-history on E:
  try {
    const h = await get('/mail/api/create-history?limit=20');
    const hit = (h.body && h.body.items || []).find(x => x.email === email && x.status === 'ok' && x.id === createdId);
    ok('C12 create-history has entry', h.status === 200 && h.body && h.body.path && h.body.path.includes('E:') && !!hit,
      'count=' + (h.body && h.body.count));
    ok('C13 create-history has handle', !!hit && hit.handle === handle);
  } catch (e) { ok('C12 create-history has entry', false, e.message); }

  // C14 login-history has register
  try {
    const h = await get('/mail/api/login-history?limit=50');
    const hit = (h.body && h.body.items || []).find(x => x.email === email && x.method === 'register' && x.status === 'ok');
    ok('C14 login-history register', !!hit && hit.id === createdId, 'n=' + (h.body && h.body.count));
  } catch (e) { ok('C14 login-history register', false, e.message); }

  // C15 GET profile with session
  try {
    const p = await get('/mail/api/profile', { 'x-mail-session': session });
    ok('C15 GET profile', p.status === 200 && p.body && p.body.profile && p.body.profile.email === email && p.body.dir.includes('profiles'),
      'dir=' + (p.body && p.body.dir));
  } catch (e) { ok('C15 GET profile', false, e.message); }

  // C16 POST profile update
  try {
    const p = await post('/mail/api/profile', { bio: 'updated bio', school: 'New School' }, { 'x-mail-session': session });
    ok('C16 POST profile', p.status === 200 && p.body && p.body.profile && p.body.profile.bio === 'updated bio' && p.body.profile.school === 'New School');
  } catch (e) { ok('C16 POST profile', false, e.message); }

  // C17 idchat users has handle
  try {
    const list = JSON.parse(fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\infinity_memory\\idchat_users.json', 'utf8'));
    const hit = Array.isArray(list) && list.find(u => u.handle === handle);
    ok('C17 idchat user upserted', !!hit && hit.kind === 'you');
  } catch (e) { ok('C17 idchat user upserted', false, e.message); }

  // C18 login same account
  try {
    const r = await post('/mail/api/login', { email, password: 'pass1234' });
    ok('C18 login created account', r.status === 200 && r.body && r.body.session);
  } catch (e) { ok('C18 login created account', false, e.message); }

  // C19 oauth routes 410
  for (const path of ['/mail/api/oauth/status', '/mail/oauth/google', '/mail/oauth/microsoft']) {
    try {
      const r = await fetch(base + path, { redirect: 'manual' });
      ok('C19 ' + path + ' 410', r.status === 410, 'HTTP ' + r.status);
    } catch (e) { ok('C19 ' + path + ' 410', false, e.message); }
  }

  // C20 home no gmail + create link
  try {
    const home = await (await fetch(base + '/')).text();
    ok('C20 home create link no gmail', home.includes('create @sara.com') && home.includes('/mail#create') && !home.includes('Login with Gmail') && !home.includes('id="btnGoogle"'));
  } catch (e) { ok('C20 home create link no gmail', false, e.message); }

  // C21 idchat page still 200
  try {
    const t = encodeURIComponent('sara-580e0344403d852b3eed9c209c1739ba');
    const r = await fetch(base + '/idchat?token=' + t);
    ok('C21 idchat 200', r.status === 200);
  } catch (e) { ok('C21 idchat 200', false, e.message); }

  // cleanup logout
  try { await post('/mail/api/logout', {}, { 'x-mail-session': session }); } catch (e) {}

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'MAIL_CREATE_OK' : 'MAIL_CREATE_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.530Z  |  warped 2026-12-16T04:04:31.927Z (+00:00:17.181)  |  5.0x  |  saved 17.181s  |  real 00:00:08.590  |  modelled 00:00:25.771  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
