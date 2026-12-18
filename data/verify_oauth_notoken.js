'use strict';
const { ownerPassword } = require('./_secrets.cjs');
const http = require('node:http');
let pass = 0, fail = 0;
function ok(n, c, d) { if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); } else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); } }
function req(method, p, bodyStr) {
  return new Promise((resolve, reject) => {
    const headers = {};
    if (bodyStr) { headers['Content-Type'] = 'application/json'; headers['Content-Length'] = Buffer.byteLength(bodyStr); }
    const r = http.request({ host: '127.0.0.1', port: 80, path: p, method, family: 4, headers }, res => {
      let b = ''; res.on('data', c => b += c); res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', reject); r.setTimeout(8000, () => r.destroy(new Error('timeout')));
    if (bodyStr) r.write(bodyStr);
    r.end();
  });
}
(async () => {
  const page = await req('GET', '/mail');
  ok('T1 /mail no token', page.status === 200 && /sign in|create @sara/i.test(page.body), 'status=' + page.status);
  ok('T1b mail has create form', page.body.includes('create @sara.com') && page.body.includes('id="crLocal"'));
  ok('T1c no Gmail buttons', !page.body.includes('Login with Gmail') && !page.body.includes('Continue with Google'));

  const st = await req('GET', '/mail/api/oauth/status');
  ok('T2 oauth status 410 removed', st.status === 410 && /removed|@sara\.com/i.test(st.body), 'status=' + st.status);

  const g = await req('GET', '/mail/oauth/google');
  ok('T3 google 410', g.status === 410 && /removed|@sara\.com/i.test(g.body), 'status=' + g.status);

  const m = await req('GET', '/mail/oauth/microsoft');
  ok('T4 microsoft 410', m.status === 410 && /removed|@sara\.com/i.test(m.body), 'status=' + m.status);

  const login = await req('POST', '/mail/api/login', JSON.stringify({ email: 'whatisthis@sara.com', password: 'wrong' }));
  ok('T5 login no token', login.status === 401 && /password/i.test(login.body) && !/token required/i.test(login.body), 'status=' + login.status);

  const login2 = await req('POST', '/mail/api/login', JSON.stringify({ email: 'whatisthis@sara.com', password: ownerPassword() }));
  let j = null; try { j = JSON.parse(login2.body); } catch (e) {}
  ok('T6 login ok no token', login2.status === 200 && j && j.ok && j.session, 'session_len=' + (j && j.session ? j.session.length : 0));

  const home = await req('GET', '/');
  ok('T7 home no oauth buttons + create link', home.status === 200 && !home.body.includes('btnGoogle') && home.body.includes('create @sara.com') && home.body.includes('/mail#create'), 'len=' + home.body.length);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'OAUTH_NOTOKEN_OK' : 'OAUTH_NOTOKEN_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });

// time: real 2026-12-16T04:04:06.544Z  |  warped 2026-12-16T04:04:31.969Z (+00:00:17.209)  |  5.0x  |  saved 17.209s  |  real 00:00:08.604  |  modelled 00:00:25.813  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
