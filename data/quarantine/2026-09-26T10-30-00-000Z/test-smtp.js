// test-smtp.js — full SMTP transaction through the tunnel public port.
// usage: node test-smtp.js <host> <port>
// exits 0 on full 220/EHLO/MAIL/RCPT/DATA/250/QUIT success, 1 otherwise.
const net = require('net');

const HOST = process.argv[2] || '127.0.0.1';
const PORT = parseInt(process.argv[3], 10) || 4125;

function run() {
  return new Promise((resolve) => {
    const out = [];
    const s = net.connect({ host: HOST, port: PORT });
    let buf = '';
    let stage = 0;
    const killer = setTimeout(() => { out.push('TIMEOUT'); try { s.destroy(); } catch (e) {} resolve({ ok: false, out }); }, 20000);
    const stop = (ok) => { clearTimeout(killer); try { s.end(); } catch (e) {} setTimeout(() => resolve({ ok, out }), 300); };
    const send = (cmd) => { out.push('C: ' + cmd); s.write(cmd + '\r\n'); };
    s.setEncoding('utf8');
    s.on('connect', () => {});
    s.on('data', (d) => {
      buf += d;
      let k;
      while ((k = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, k).replace(/\r$/, '');
        buf = buf.slice(k + 1);
        if (!line) continue;
        out.push('S: ' + line);
        if (/^\d{3}-/.test(line)) continue;
        const code = line.slice(0, 3);
        if (stage === 0 && code === '220') { stage = 1; send('EHLO tunnel-test'); }
        else if (stage === 1 && code === '250') { stage = 2; send('MAIL FROM:<tunnel@sara.local>'); }
        else if (stage === 2 && code === '250') { stage = 3; send('RCPT TO:<tunnel-loopback@sara.local>'); }
        else if (stage === 3 && code === '250') { stage = 4; send('DATA'); }
        else if (stage === 4 && code === '354') {
          stage = 5;
          send('Subject: tunnel loopback test\r\nFrom: tunnel@sara.local\r\nTo: tunnel-loopback@sara.local\r\n\r\ntunnel ok\r\n.');
        }
        else if (stage === 5 && code === '250') { stage = 6; send('QUIT'); }
        else if (stage === 6 && code === '221') { stop(true); return; }
        else if (/^[45]/.test(code)) { stop(false); return; }
      }
    });
    s.on('error', (e) => { out.push('ERR ' + e.message); stop(false); });
    s.on('close', () => {});
  });
}

(async () => {
  const jobs = [run(), run(), run()];
  const results = await Promise.all(jobs);
  results.forEach((r, i) => {
    console.log('--- conn ' + (i + 1) + ' ' + (r.ok ? 'OK' : 'FAIL') + ' ---');
    r.out.forEach(l => console.log('  ' + l));
  });
  const allOk = results.every(r => r.ok);
  console.log(allOk ? 'TUNNEL_SMTP_ALL_OK' : 'TUNNEL_SMTP_FAIL');
  process.exit(allOk ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.079Z  |  warped 2026-12-16T04:04:30.572Z (+00:00:16.277)  |  5.0x  |  saved 16.277s  |  real 00:00:08.139  |  modelled 00:00:24.416  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
