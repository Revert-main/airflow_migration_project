const dns = require('dns').promises;
const net = require('net');

const FROM = 'probe@124-122-39-165.nip.io';   // nip.io resolves to our own public IP - no third-party domain used
const TO = 'tr4200812@gmail.com';

function smtp(host, port, steps) {
  return new Promise((resolve) => {
    const out = [];
    const s = net.connect({ host, port });
    let buf = '', i = 0, done = false;
    const stop = (why) => { if (done) return; done = true; clearTimeout(t); try { s.end(); } catch (e) {} resolve({ out, why, i }); };
    const t = setTimeout(() => stop('timeout'), 45000);
    s.setEncoding('utf8');
    s.on('data', (d) => {
      buf += d;
      let n;
      while ((n = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, n).replace(/\r$/, '');
        buf = buf.slice(n + 1);
        if (!line) continue;
        out.push('S ' + line);
        if (/^\d{3}-/.test(line)) continue;
        if (i < steps.length) { const c = steps[i++]; out.push('C ' + (c.length > 90 ? c.slice(0, 90) + '...' : c)); s.write(c + '\r\n'); }
        else stop('finished');
      }
    });
    s.on('error', (e) => stop('error: ' + (e.code || e.message)));
    s.on('close', () => stop('closed'));
  });
}

(async () => {
  console.log('=== reverse DNS (PTR) of our public IP 124.122.39.165 ===');
  try {
    const names = await dns.reverse('124.122.39.165');
    console.log('PTR:', JSON.stringify(names));
  } catch (e) { console.log('PTR: NONE (' + e.code + ')  -> most MX servers reject mail without rDNS'); }

  console.log('\n=== SPF / DMARC of the test sender domain ===');
  try { console.log('nip.io TXT:', JSON.stringify((await dns.resolveTxt('124-122-39-165.nip.io')).map((t) => t.join('')))); } catch (e) { console.log('nip.io TXT: ' + e.code + ' (no SPF -> neutral)'); }

  let mx = 'gmail-smtp-in.l.google.com';
  try {
    const list = (await dns.resolveMx('gmail.com')).sort((a, b) => a.priority - b.priority);
    mx = list[0].exchange;
    console.log('\nMX:', mx);
  } catch (e) { console.log('MX ERR ' + e.code); }

  const mime = [
    'From: SARA portal probe <' + FROM + '>',
    'To: <' + TO + '>',
    'Subject: direct port25 delivery test ' + new Date().toISOString(),
    'Date: ' + new Date().toUTCString(),
    'Message-ID: <direct-' + Date.now() + '@124-122-39-165.nip.io>',
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset=utf-8',
    '',
    'This message was delivered directly over port 25 (MX -> Gmail),',
    'without any SMTP relay account.',
    'Time: ' + new Date().toISOString()
  ].join('\r\n');

  console.log('\n=== direct delivery ' + mx + ':25  FROM ' + FROM + '  TO ' + TO + ' ===');
  const r = await smtp(mx, 25, [
    'EHLO sara-portal.local',
    'MAIL FROM:<' + FROM + '>',
    'RCPT TO:<' + TO + '>',
    'DATA',
    mime + '\r\n.',
    'QUIT'
  ]);
  console.log(r.out.join('\n'));
  console.log('\nwhy=' + r.why);
})();

// time: real 2026-12-16T04:04:05.198Z  |  warped 2026-12-16T04:04:27.930Z (+00:00:14.516)  |  5.0x  |  saved 14.516s  |  real 00:00:07.258  |  modelled 00:00:21.774  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
