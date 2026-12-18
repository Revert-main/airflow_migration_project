'use strict';
const http = require('node:http');
const fs = require('fs');

function req(path) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: 'GET', headers: { Accept: '*/*' } }, (x) => {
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
  const kit = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\sara-kit.js', 'utf8');
  ok('kit has ambient CSS', kit.includes('sara-amb') && kit.includes('saraAmbFloat'));
  ok('kit has mesh aurora', kit.includes('amesh') && kit.includes('saraMesh'));
  ok('kit has noise texture', kit.includes('anoise') && kit.includes('feTurbulence'));
  ok('kit has soft orbs x3', kit.includes('aorb c') && kit.includes('aorb b'));
  ok('kit has ambient dots', kit.includes('adots') && kit.includes('saraDot'));
  ok('kit has vignette', kit.includes('avign'));
  ok('kit has ambient grid', kit.includes('agrid') && kit.includes('saraScan'));
  ok('kit injects saraAmbient', kit.includes('saraAmbient'));
  ok('kit has glass card hover', kit.includes('.card:hover') && kit.includes('backdrop-filter'));
  ok('kit has modern scrollbar', kit.includes('::-webkit-scrollbar-thumb'));
  ok('kit has selection style', kit.includes('::selection'));
  ok('kit tools has HTML Check', kit.includes('/htmlcheck') && kit.includes('HTML Check'));
  ok('kit tools has API DB', kit.includes('/apidb') && kit.includes('API DB'));
  ok('kit tools has Visit Page', kit.includes('/visit'));
  ok('kit FX_BY_PATH htmlcheck', kit.includes("'/htmlcheck':'fx-emerald'"));
  ok('kit FX_BY_PATH visit', kit.includes("'/visit':'fx-aurora'"));
  ok('kit FX_BY_PATH apidb', kit.includes("'/apidb':'fx-chrome'"));
  ok('kit still SARA_KIT', kit.includes('window.SARA_KIT'));
  ok('kit still setFx', kit.includes('setFx'));

  const pages = ['/', '/htmlcheck', '/visit', '/apidb', '/hub', '/tools'];
  for (const p of pages) {
    const r = await req(p + (p === '/' ? '' : '?token=cr_3JegrHMRPzlMHMqzhKckiLryfUr'));
    ok('page ' + p + ' 200', r.s === 200, 'status=' + r.s);
    ok('page ' + p + ' has sara-kit', r.b.includes('/sara-kit.js'));
  }

  const hc = await req('/htmlcheck?token=cr_3JegrHMRPzlMHMqzhKckiLryfUr');
  ok('htmlcheck has tools card', hc.b.includes('tools · เครื่องมือ'));
  ok('htmlcheck has checkDb', hc.b.includes('function checkDb'));
  ok('htmlcheck has exportReport', hc.b.includes('function exportReport'));
  ok('htmlcheck has copyReport', hc.b.includes('function copyReport'));
  ok('htmlcheck has dbPill', hc.b.includes('id="dbPill"'));
  ok('htmlcheck has db check btn', hc.b.includes('>db check<'));
  ok('htmlcheck has export btn', hc.b.includes('>export json<'));
  ok('htmlcheck has raw history link', hc.b.includes('/api/html-check/history'));
  ok('htmlcheck has hub link', hc.b.includes('href="/hub"'));

  const ap = await req('/apidb?token=cr_3JegrHMRPzlMHMqzhKckiLryfUr');
  ok('apidb page 200', ap.s === 200, 'status=' + ap.s);
  ok('apidb has loadAll', ap.b.includes('loadAll'));

  const amb = await req('/tools?token=cr_3JegrHMRPzlMHMqzhKckiLryfUr');
  ok('tools loads kit ambient via sara-kit', amb.b.includes('/sara-kit.js'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('FX_AMBIENT_FAILED=' + fail); process.exit(1); }
  console.log('FX_AMBIENT_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.500Z  |  warped 2026-12-16T04:04:31.837Z (+00:00:17.121)  |  5.0x  |  saved 17.121s  |  real 00:00:08.560  |  modelled 00:00:25.681  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
