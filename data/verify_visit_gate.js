'use strict';
const http = require('node:http');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, headers, method) {
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: method || 'GET', headers: headers || {}
    }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, ct: x.headers['content-type'] || '', b }));
    });
    r.on('error', (e) => resolve({ s: 0, ct: '', b: e.message }));
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}

let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}

(async () => {
  const home = await req('/');
  ok('GET / 200', home.s === 200, 'status=' + home.s);
  ok('home has visitGate', home.b.includes('id="visitGate"'));
  ok('home has visit gate CSS', home.b.includes('#visitGate'));
  ok('home has vgEnter', home.b.includes('vgEnter'));
  ok('home has vgRemember', home.b.includes('vgRemember'));
  ok('home has visit notice TH', home.b.includes('visit page') || home.b.includes('VISIT PAGE') || home.b.includes('เข้าหน้าแรก'));
  ok('home has visitGate fn', home.b.includes('function visitGate') || home.b.includes('visitGate()'));
  ok('home has saraVisitOk', home.b.includes('saraVisitOk'));
  ok('home has saraVisitRemember', home.b.includes('saraVisitRemember'));
  ok('home has nogate', home.b.includes('nogate'));
  ok('home has forcevisit', home.b.includes('forcevisit'));
  ok('home gate hidden attr present', home.b.includes('id="visitGate" hidden') || home.b.includes('hidden role="dialog"'));
  ok('home links /visit', home.b.includes('/visit'));
  // home content still present for other verifies
  ok('home still freeBanner', home.b.includes('freeBanner') || home.b.includes('FREE ALL SERVER'));
  ok('home still buildPct', home.b.includes('buildPct'));
  ok('home still aiCheckCard', home.b.includes('aiCheckCard'));

  const visit = await req('/visit?token=' + TOK);
  ok('GET /visit 200', visit.s === 200, 'status=' + visit.s);
  ok('visit content-type html', visit.ct.includes('text/html'), 'ct=' + visit.ct);
  ok('visit title', visit.b.includes('VISIT PAGE'));
  ok('visit badge', visit.b.includes('visit page'));
  ok('visit enter btn', visit.b.includes('btnEnter') || visit.b.includes('visit=1'));
  ok('visit remember', visit.b.includes('rememberVisit'));
  ok('visit TH notice', visit.b.includes('แจ้งเตือน'));
  ok('visit saraVisitOk', visit.b.includes('saraVisitOk'));
  ok('visit enter to home', visit.b.includes('/?visit=1'));

  const force = await req('/?forcevisit=1');
  ok('home forcevisit still 200', force.s === 200, 'status=' + force.s);
  ok('home forcevisit has gate', force.b.includes('visitGate'));

  const nogate = await req('/?nogate=1');
  ok('home nogate 200', nogate.s === 200, 'status=' + nogate.s);
  ok('home nogate has skip logic', nogate.b.includes('nogate'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('VISIT_GATE_FAILED=' + fail); process.exit(1); }
  console.log('VISIT_GATE_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.583Z  |  warped 2026-12-16T04:04:32.086Z (+00:00:17.288)  |  5.0x  |  saved 17.288s  |  real 00:00:08.643  |  modelled 00:00:25.931  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
