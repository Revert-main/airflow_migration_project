'use strict';
/* LAN service sweep for the operator surfaces, run through cd_airflow.
 *
   All targets are fixed here on purpose: no caller-supplied URL, path or
   command. The host is the measured default-route IP from lan_ip.cjs, so a
   DHCP change cannot turn this check into a false alarm. The one exception is
   code-server :8090, which is bound to loopback by design (--auth none) and is
   deliberately checked there instead of over the LAN. */

const http = require('http');
const lan = require('./lan_ip.cjs');

const live = lan.current();
if (!live || !/^\d+\.\d+\.\d+\.\d+$/.test(live.ip)) {
  console.error('LAN IP unavailable: ' + JSON.stringify(live));
  process.exit(1);
}
const IP = live.ip;

function probe(url, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(url, { timeout: timeoutMs }, (res) => {
      let body = '';
      res.setEncoding('utf8');
      res.on('data', (chunk) => { if (body.length < 4096) body += chunk; });
      res.on('end', () => resolve({ ok: res.statusCode === 200, status: res.statusCode,
                                    preview: body.slice(0, 96).replace(/\s+/g, ' ') }));
    });
    req.on('timeout', () => req.destroy(new Error('timeout')));
    req.on('error', (err) => resolve({ ok: false, status: 0, preview: err.code || err.message }));
  });
}

/* Fixed routes only. `expect` documents why the route is on this list. */
const CHECKS = [
  { name: 'portal :80 health',      url: 'http://' + IP + '/tools/health',           expect: 'LAN management entry' },
  { name: 'whatisthis :8788',       url: 'http://' + IP + ':8788/api/botphotal/health', expect: 'assistant / botphotal' },
  { name: 'mode-chat :8022',        url: 'http://' + IP + ':8022/api/status',        expect: 'mode chat service' },
  { name: 'infinity-api :5000',     url: 'http://' + IP + ':5000/status',            expect: 'infinity API' },
  { name: 'airflow :8091',          url: 'http://' + IP + ':8091/api/v2/monitor/health', expect: 'WSL Airflow API' },
  { name: 'vscode panel :8095',     url: 'http://' + IP + ':8095/healthz',           expect: 'portal /vscode proxy, LAN entry' },
  { name: 'vscode panel page :8095',url: 'http://' + IP + ':8095/',                  expect: 'management page through proxy' },
  { name: 'screensys :8097',        url: 'http://' + IP + ':8097/status',            expect: 'bot eyes/hands' },
  { name: 'code-server :8090 (loop)',url: 'http://127.0.0.1:8090/healthz',           expect: 'local editor, loopback by design' }
];

(async () => {
  const results = [];
  for (const c of CHECKS) results.push(Object.assign({}, c, await probe(c.url, 12000)));
  for (const r of results) {
    console.log((r.ok ? 'PASS ' : 'FAIL ') + r.name + ' -> ' + r.status + ' ' + r.preview + '  [' + r.expect + ']');
  }
  const failed = results.filter(r => !r.ok);
  console.log(JSON.stringify({ ok: failed.length === 0, measuredIp: IP, passed: results.length - failed.length,
                               total: results.length, failed: failed.map(r => r.name) }));
  process.exitCode = failed.length ? 1 : 0;
})();

// time: real 2026-12-16T04:04:06.522Z  |  warped 2026-12-16T04:04:31.902Z (+00:00:17.164)  |  5.0x  |  saved 17.164s  |  real 00:00:08.582  |  modelled 00:00:25.746  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
