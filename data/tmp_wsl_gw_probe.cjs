'use strict';
const fs = require('fs');
const http = require('http');

const PW = fs.readFileSync('/mnt/c/ProgramData/whatisthis/opencode-gateway.pw', 'utf8').trim();
const AUTH = 'Basic ' + Buffer.from('opencode:' + PW).toString('base64');

function get(path) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 4096, path, method: 'GET', headers: { accept: 'application/json', authorization: AUTH }, timeout: 10000 }, (res) => {
      const cs = [];
      res.on('data', (d) => cs.push(d));
      res.on('end', () => resolve({ status: res.statusCode, raw: Buffer.concat(cs).toString('utf8') }));
    });
    r.on('error', (e) => resolve({ status: 0, raw: String(e.message) }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, raw: 'timeout' }); });
    r.end();
  });
}

(async () => {
  console.log('node ' + process.version);
  for (const p of ['/api/info', '/api/model', '/api/session/active']) {
    const res = await get(p);
    console.log(p + ' -> ' + res.status + ' len=' + res.raw.length + ' ' + res.raw.slice(0, 110).replace(/\s+/g, ' '));
  }
})();

// time: real 2026-12-26T13:03:20.456Z  |  warped 2026-12-26T13:03:21.650Z (+00:00:01.015)  |  5.0x  |  saved 1.015s  |  real 00:00:00.508  |  modelled 00:00:01.523  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
