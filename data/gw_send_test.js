const http = require('http');

function req(method, path, body, headers) {
  return new Promise((resolve) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const h = Object.assign({ 'Content-Type': 'application/json' }, headers || {});
    if (data) h['Content-Length'] = Buffer.byteLength(data);
    const r = http.request({ host: '127.0.0.1', port: 80, path, method, headers: h }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 400000) b += d; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, json: j, text: b });
      });
    });
    r.on('error', (e) => resolve({ status: 0, json: null, text: e.message }));
    r.setTimeout(60000, () => { r.destroy(); resolve({ status: 0, json: null, text: 'timeout' }); });
    if (data) r.write(data);
    r.end();
  });
}

(async () => {
  const targets = [];
  let fromDomain = '';
  for (const a of process.argv.slice(2)) {
    if (a.indexOf('--from=') === 0) fromDomain = a.slice(7).toLowerCase();
    else targets.push(a);
  }
  if (!targets.length) targets.push('tr4200812@gmail.com', 'sarut@op.europa.eu');

  const st = await req('GET', '/mail/api/gw/status');
  const o = (st.json && st.json.outbound) || {};
  console.log('mode=' + o.mode + ' ready=' + o.ready + ' host=' + o.host + ':' + o.port + ' secure=' + o.secure +
    ' user=' + o.user + ' has_pass=' + o.has_pass);
  if (o.mode === 'relay' && !o.ready) { console.log('STOP: mode=relay but relay credentials are missing'); process.exit(2); }

  const rnd = Math.random().toString(36).slice(2, 10);
  const localPart = 'send' + rnd;
  const reg = await req('POST', '/mail/api/register', {
    email: fromDomain ? (localPart + '@' + fromDomain) : localPart,
    password: 'pass1234', display_name: 'send test'
  });
  const session = (reg.json && reg.json.session) || '';
  const me = (reg.json && reg.json.email) || '';
  if (!session) { console.log('STOP: register failed ' + reg.text.slice(0, 200)); process.exit(2); }
  console.log('sender_account=' + me);
  const ha = { 'x-mail-session': session };

  if (o.ready) {
    const auth = await req('POST', '/mail/api/gw/auth-test', {}, ha);
    if (auth.status === 200 && auth.json && auth.json.ok) {
      console.log('AUTH_OK ms=' + auth.json.ms + ' smtp=' + String(auth.json.smtp).trim());
    } else {
      console.log('AUTH_FAILED status=' + auth.status + ' error=' + String((auth.json && auth.json.error) || auth.text).slice(0, 300));
      console.log('(mode=' + o.mode + ' -> sending will fall back to direct port25)');
    }
  } else {
    console.log('relay not configured -> sending will use DIRECT port25 delivery (mode=' + o.mode + ')');
  }

  let bad = 0;
  for (const to of targets) {
    const t0 = Date.now();
    const r = await req('POST', '/mail/api/gw/test', {
      to,
      subject: 'SARA portal outbound test ' + new Date().toISOString(),
      body: 'This is an outbound test from the SARA portal mail gateway.\nTime: ' + new Date().toISOString()
    }, ha);
    const ms = Date.now() - t0;
    console.log('\n=== TO ' + to + ' ===');
    if (r.status === 200 && r.json && r.json.ok) {
      const rl = r.json.relay || {};
      console.log('RESULT=ACCEPTED status=' + r.status + ' ms=' + ms + ' via=' + (r.json.via || ''));
      console.log('target=' + rl.host + ':' + rl.port + ' smtp_ms=' + rl.ms + ' response=' + String(rl.response || '').trim());
      if (rl.log) console.log('log:\n  ' + rl.log.join('\n  '));
    } else {
      bad++;
      const rl = (r.json && r.json.smtp) || {};
      console.log('RESULT=FAILED status=' + r.status + ' ms=' + ms);
      console.log('error=' + String((r.json && r.json.error) || r.text).slice(0, 400));
      if (rl.log) console.log('log:\n  ' + rl.log.join('\n  '));
    }
  }
  const st2 = await req('GET', '/mail/api/gw/status');
  console.log('\nstatus_after: received=' + (st2.json && st2.json.inbound.received) + ' rejected=' + (st2.json && st2.json.inbound.rejected));
  process.exit(bad ? 1 : 0);
})();

// time: real 2026-12-16T04:04:05.939Z  |  warped 2026-12-16T04:04:30.155Z (+00:00:15.999)  |  5.0x  |  saved 15.999s  |  real 00:00:08.000  |  modelled 00:00:23.999  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
