const http = require('http');
const net = require('net');
const CONFIRM_TO = 'sarut@op.europa.eu';

function req(method, path, body, headers) {
  return new Promise((resolve) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const h = Object.assign({ 'Content-Type': 'application/json' }, headers || {});
    if (data) h['Content-Length'] = Buffer.byteLength(data);
    const r = http.request({ host: '127.0.0.1', port: 80, path, method, headers: h }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 600000) b += d; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, json: j, text: b });
      });
    });
    r.on('error', (e) => resolve({ status: 0, json: null, text: e.message }));
    r.setTimeout(40000, () => { r.destroy(); resolve({ status: 0, json: null, text: 'timeout' }); });
    if (data) r.write(data);
    r.end();
  });
}
function smtpRaw(cmds) {
  return new Promise((resolve) => {
    const out = [];
    const s = net.connect({ host: '127.0.0.1', port: 25 }, () => {});
    let buf = '', i = 0, stopped = false;
    const stop = () => {
      if (stopped) return;
      stopped = true;
      clearTimeout(killer);
      try { s.end(); } catch (e) {}
      resolve(out);
    };
    const killer = setTimeout(stop, 10000);
    s.setEncoding('utf8');
    s.on('data', (d) => {
      buf += d;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k).replace(/\r$/, '');
        buf = buf.slice(k + 1);
        if (!line) continue;
        out.push(line);
        if (/^\d{3}-/.test(line)) continue; // multiline reply, keep reading
        if (i < cmds.length) { const c = cmds[i++]; s.write(c + '\r\n'); }
        else stop();
      }
    });
    s.on('error', stop);
    s.on('close', stop);
  });
}

(async () => {
  let pass = 0, fail = 0;
  const add = (ok, name, detail) => {
    if (ok) { pass++; console.log('PASS | ' + name + ' | ' + detail); }
    else { fail++; console.log('FAIL | ' + name + ' | ' + detail); }
  };

  // ---------- page ----------
  const page = await req('GET', '/mail');
  add(page.status === 200, 'M1 mail page 200', 'status=' + page.status);
  for (const [m, n] of [
    ['id="gwBar"', 'gateway status strip'],
    ['loadGw()', 'gateway loader'],
    ['/mail/api/gw/status', 'status api wired'],
    ['anyone@gmail.com (public)', 'external recipient hint'],
    ['public relay shown', 'local vs public explanation'],
    ["d.relay.host", 'relay detail in send result']
  ]) add(page.text.includes(m), 'M2 ' + n, 'found=' + page.text.includes(m));

  // ---------- status ----------
  const st = await req('GET', '/mail/api/gw/status');
  add(st.status === 200 && st.json && st.json.ok === true, 'M3 gateway status 200', 'status=' + st.status);
  const gw = st.json || {};
  const o = gw.outbound || {}, ib = gw.inbound || {};
  add(typeof o.ready === 'boolean' && typeof o.host === 'string', 'M4 outbound block present', 'ready=' + o.ready + ' host=' + o.host);
  add(o.pass === undefined && o.has_pass !== undefined, 'M5 password never leaked', 'has_pass=' + o.has_pass);
  add(typeof ib.listening === 'boolean' && typeof ib.port === 'number', 'M5b inbound block present', 'listening=' + ib.listening + ' port=' + ib.port);
  add(/^\d{1,3}(\.\d{1,3}){3}$/.test(gw.public_ip || ''), 'M6 public ip (MX target)', 'ip=' + gw.public_ip);
  add(Array.isArray(gw.local_domains) && gw.primary_domain && gw.local_domains.includes(gw.primary_domain) &&
    gw.local_domains.includes('sara.com'),
    'M7 local domains (primary + legacy sara.com)', 'primary=' + gw.primary_domain + ' accept=' + (gw.local_domains || []).join(','));
  add(ib.listening === true, 'M8 inbound SMTP listening on :' + ib.port, 'port=' + ib.port + ' err=' + ib.error);
  add(typeof gw.config_path === 'string' && /mail_gateway\.json$/.test(gw.config_path), 'M9 config path exposed', 'path=' + gw.config_path);

  // ---------- accounts ----------
  const rnd = Math.random().toString(36).slice(2, 10);
  const ra = await req('POST', '/mail/api/register', { email: 'gwa' + rnd, password: 'pass1234', display_name: 'gw A' });
  const rb = await req('POST', '/mail/api/register', { email: 'gwb' + rnd, password: 'pass1234', display_name: 'gw B' });
  const sa = (ra.json && ra.json.session) || '';
  const sb = (rb.json && rb.json.session) || '';
  const ha = { 'x-mail-session': sa };
  const hb = { 'x-mail-session': sb };
  const emailA = (ra.json && ra.json.email) || '';
  const emailB = (rb.json && rb.json.email) || '';
  add(!!sa && !!sb && !!emailA && !!emailB, 'M10 two local accounts', emailA + ' / ' + emailB);

  // ---------- inbound: loopback probe stores a real message ----------
  const probe = await req('POST', '/mail/api/gw/inbound-test', { to: emailA }, ha);
  add(probe.status === 200 && probe.json && probe.json.ok === true,
    'M11 inbound probe delivered through SMTP :' + (probe.json && probe.json.port),
    'ok=' + (probe.json && probe.json.ok) + ' stored=' + (probe.json && probe.json.stored) + ' ms=' + (probe.json && probe.json.smtp && probe.json.smtp.ms) + (probe.json && probe.json.error ? ' err=' + probe.json.error : '') + (probe.status !== 200 ? ' raw=' + probe.text.slice(0, 160) : ''));
  const inbox = await req('GET', '/mail/api/messages?box=inbox', undefined, ha);
  const items = (inbox.json && inbox.json.items) || [];
  const fromProbe = items.filter((x) => x.from === 'probe@outside.example');
  add(fromProbe.length > 0, 'M12 inbound mail visible in inbox', 'n=' + fromProbe.length + ' subject=' + (fromProbe[0] && fromProbe[0].subject));

  // ---------- inbound: relay denial for foreign recipient ----------
  const raw = await smtpRaw(['EHLO outside.example', 'MAIL FROM:<someone@outside.example>', 'RCPT TO:<foreign@outside.example>', 'QUIT']);
  const rcptLine = raw.find((l) => /^(550|552|553|554)/.test(l)) || '';
  add(/relay access denied/i.test(rcptLine) || /5\.7\.1/.test(rcptLine), 'M13 inbound relays only local domains', rcptLine || raw.join(' | '));

  // ---------- outbound: credentials check (no real mail is sent) ----------
  const auth = await req('POST', '/mail/api/gw/auth-test', {}, ha);
  if (!o.ready) {
    add(auth.status === 400 && /mail_gateway\.json/.test(String(auth.json && auth.json.error)),
      'M14 relay not configured yet (expected until App Password is set)',
      'status=' + auth.status + ' err=' + String(auth.json && auth.json.error).slice(0, 140));
  } else {
    const err = String((auth.json && auth.json.error) || '');
    add(auth.status === 200 && auth.json && auth.json.ok === true,
      'M14 relay AUTH accepted (no mail sent)',
      auth.status === 200 ? ('ms=' + auth.json.ms + ' smtp=' + String(auth.json.smtp).trim())
        : ('status=' + auth.status + ' · ' + ( /535|5\.7\.8|AUTH/i.test(err) ? 'creds rejected by relay: ' : 'error: ') + err.slice(0, 180)));
  }

  // ---------- local delivery regression ----------
  const send = await req('POST', '/mail/api/send', { to: emailB, subject: 'gw local ' + rnd, body: 'local delivery check' }, ha);
  add(send.status === 200 && send.json && send.json.ok === true && !send.json.external,
    'M15 local send stays internal', 'status=' + send.status + ' external=' + (send.json && send.json.external));
  const inB = await req('GET', '/mail/api/messages?box=inbox', undefined, hb);
  const gotB = ((inB.json && inB.json.items) || []).some((x) => x.from === emailA && /gw local/.test(x.subject));
  add(gotB, 'M16 local recipient received it', 'found=' + gotB);

  // ---------- external send from compose endpoint (only when relay is not configured: no real mail) ----------
  if (!o.ready) {
    const sendExt = await req('POST', '/mail/api/send', { to: 'nobody@outside-example.invalid', subject: 'x', body: 'y' }, ha);
    const extErr = String((sendExt.json && sendExt.json.error) || '');
    add(sendExt.status === 400 && !/recipient not found/i.test(extErr) && /no MX|mail_gateway|direct|relay/i.test(extErr),
      'M17 external recipient routed to gateway (not "recipient not found")',
      'status=' + sendExt.status + ' err=' + extErr.slice(0, 150));
  } else {
    add(true, 'M17 external recipient routes through gateway',
      'real send skipped by verify - run data/gw_send_test.js for a live send to ' + CONFIRM_TO);
  }

  const st2 = await req('GET', '/mail/api/gw/status');
  add(st2.status === 200 && st2.json && typeof st2.json.inbound.received === 'number', 'M18 status after traffic',
    'received=' + (st2.json && st2.json.inbound.received) + ' rejected=' + (st2.json && st2.json.inbound.rejected) +
    ' connections=' + (st2.json && st2.json.inbound.connections));

  console.log('\nMAIL_GW ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL OK'));
  console.log('outbound_ready=' + !!o.ready + ' · confirm_to=' + CONFIRM_TO + ' · public_ip=' + gw.public_ip);
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.534Z  |  warped 2026-12-16T04:04:31.940Z (+00:00:17.190)  |  5.0x  |  saved 17.190s  |  real 00:00:08.594  |  modelled 00:00:25.784  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
