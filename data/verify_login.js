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
  return { status: r.status, body: j, headers: r.headers };
}
async function get(path, headers) {
  const r = await fetch(base + path, { headers: headers || {} });
  let j = null;
  try { j = await r.json(); } catch (e) {}
  return { status: r.status, body: j };
}
(async () => {
  // 1. owner login
  let ownerSession = '';
  try {
    const r = await post('/mail/api/login', { email: 'whatisthis@sara.com', password: ownerPassword() });
    ownerSession = (r.body && r.body.session) || '';
    ok('L1 owner login', r.status === 200 && ownerSession.length > 10 && !r.body.need_otp,
      'email=' + (r.body && r.body.email) + ' otp=' + (r.body && r.body.need_otp));
  } catch (e) { ok('L1 owner login', false, e.message); }

  // 2. owner bootstrap
  try {
    const r = await get('/mail/api/bootstrap', { 'x-mail-session': ownerSession });
    ok('L2 owner bootstrap', r.status === 200 && r.body && r.body.logged_in && r.body.email === 'whatisthis@sara.com',
      'email=' + (r.body && r.body.email));
  } catch (e) { ok('L2 owner bootstrap', false, e.message); }

  // 3. wrong password
  try {
    const r = await post('/mail/api/login', { email: 'whatisthis@sara.com', password: 'wrong' });
    ok('L3 wrong password 401', r.status === 401, 'HTTP ' + r.status);
  } catch (e) { ok('L3 wrong password 401', false, e.message); }

  // 4. OTP verify gone
  try {
    const r = await post('/mail/api/otp/verify', { email: 'x@y.com', code: '123456' });
    ok('L4 otp verify 410', r.status === 410, 'HTTP ' + r.status);
  } catch (e) { ok('L4 otp verify 410', false, e.message); }

  // 5. phone endpoint gone
  try {
    const r = await post('/mail/api/phone', { phone: '+66800000000' });
    ok('L5 phone 410', r.status === 410, 'HTTP ' + r.status);
  } catch (e) { ok('L5 phone 410', false, e.message); }

  // 6. register general user (no phone) + login same form
  const genEmail = 'user' + Date.now().toString(36) + '@example.com';
  let genSession = '';
  try {
    const r = await post('/mail/api/register', { email: genEmail, password: 'pass1234', display_name: 'User' });
    genSession = (r.body && r.body.session) || '';
    ok('L6 register user', r.status === 200 && genSession && !r.body.need_otp,
      'email=' + (r.body && r.body.email));
  } catch (e) { ok('L6 register user', false, e.message); }

  try {
    const r = await post('/mail/api/login', { email: genEmail, password: 'pass1234' });
    ok('L7 user login same form', r.status === 200 && r.body && r.body.session && !r.body.need_otp,
      'email=' + (r.body && r.body.email));
  } catch (e) { ok('L7 user login same form', false, e.message); }

  // 8. owner + user accounts list identical shape
  try {
    const a = await get('/mail/api/accounts', { 'x-mail-session': ownerSession });
    const shapeOk = a.status === 200 && Array.isArray(a.body.accounts) &&
      a.body.accounts.every(x => x.email && !('phone_masked' in x) && !('phone' in x));
    ok('L8 accounts no phone fields', shapeOk, 'n=' + (a.body && a.body.accounts && a.body.accounts.length));
  } catch (e) { ok('L8 accounts no phone fields', false, e.message); }

  // 9. UI pages no OTP
  try {
    const t = await (await fetch(base + '/mail')).text();
    ok('L9 mail UI no OTP', t.includes('/helpbot.js') && !t.includes('formOtp') && !t.includes('otpCode') && !t.includes('id="crPhoneVerify"'),
      'len=' + t.length);
  } catch (e) { ok('L9 mail UI no OTP', false, e.message); }

  try {
    const t = await (await fetch(base + '/')).text();
    ok('L10 home UI no OTP', t.includes('whatisthis@sara.com') && !t.includes('otpView') && !t.includes('otpCode') && t.includes('doLogin'),
      'len=' + t.length);
  } catch (e) { ok('L10 home UI no OTP', false, e.message); }

  // 11. logout owner
  try {
    const r = await post('/mail/api/logout', {});
    const r2 = await get('/mail/api/bootstrap', { 'x-mail-session': ownerSession });
    ok('L11 logout', r.status === 200, 'HTTP ' + r.status);
  } catch (e) { ok('L11 logout', false, e.message); }

  // 12. register accepts bare local part -> @sara.local
  try {
    const local = 'bare' + Date.now().toString(36);
    const r = await post('/mail/api/register', { email: local, password: 'pass1234', display_name: 'Bare' });
    ok('L12 bare local register', r.status === 200 && r.body && /@sara\.local$/.test(r.body.email),
      'email=' + (r.body && r.body.email));
  } catch (e) { ok('L12 bare local register', false, e.message); }

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  console.log(fail === 0 ? 'LOGIN_EVERYTHING_OK' : 'LOGIN_FAILED=' + fail);
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.524Z  |  warped 2026-12-16T04:04:31.908Z (+00:00:17.169)  |  5.0x  |  saved 17.169s  |  real 00:00:08.584  |  modelled 00:00:25.753  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
