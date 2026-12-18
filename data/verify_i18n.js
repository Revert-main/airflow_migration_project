const base = 'http://localhost';
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}
async function get(path) {
  const r = await fetch(base + path);
  const text = await r.text();
  return { status: r.status, text };
}
(async () => {
  /* I1 — script served */
  const js = await get('/i18n.js');
  ok('I1 /i18n.js 200', js.status === 200, 'status=' + js.status);
  ok('I2 DICT present', js.text.includes('var DICT'));
  ok('I3 dual mode default', js.text.includes("mode = 'both'") || js.text.includes('mode = "both"'));
  ok('I4 setMode API', js.text.includes('setMode'));
  ok('I5 EN·TH button', js.text.includes('data-m="both"') || js.text.includes("data-m='both'"));
  ok('I6 TH dictionary sample', js.text.includes('เข้าสู่ระบบ') && js.text.includes('หน้าแรก'));
  ok('I7 EN dictionary sample', js.text.includes("'Sign in'") || js.text.includes('"Sign in"') || js.text.includes('Sign in'));
  ok('I8 floating bar id', js.text.includes('saraI18nBar'));
  ok('I9 MutationObserver', js.text.includes('MutationObserver'));
  ok('I10 localStorage saraLang', js.text.includes('saraLang'));

  /* pages must inject /i18n.js via server sendFile */
  const pages = ['/', '/mail', '/hub', '/idchat', '/binary', '/tools', '/chat'];
  for (const p of pages) {
    const r = await get(p);
    ok('I-Inject ' + p, r.status === 200 && r.text.includes('/i18n.js'),
      'status=' + r.status + ' inject=' + r.text.includes('/i18n.js'));
  }

  /* home dual content still present */
  const home = await get('/');
  ok('I-Home has Thai', home.text.includes('หน้าแรก') || home.text.includes('โครงการ') || home.text.includes('ไทย'));
  ok('I-Home has EN', /Home|system under construction|FREE ALL/i.test(home.text));

  /* mail has create form + will get i18n */
  const mail = await get('/mail');
  ok('I-Mail create form', mail.text.includes('crLocal') || mail.text.includes('create'));

  /* no oauth regressions */
  ok('I-OAuth still 410', (await fetch(base + '/mail/api/oauth/status')).status === 410);

  /* helpbot + sara-kit still injected alongside i18n */
  ok('I-Helpbot still', home.text.includes('/helpbot.js'));
  ok('I-SaraKit still', home.text.includes('/sara-kit.js'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('I18N_FAILED=' + fail); process.exit(1); }
  console.log('I18N_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.514Z  |  warped 2026-12-16T04:04:31.877Z (+00:00:17.147)  |  5.0x  |  saved 17.147s  |  real 00:00:08.574  |  modelled 00:00:25.721  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
