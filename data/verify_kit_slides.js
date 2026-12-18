const http = require('http');
const fs = require('fs');
const root = 'F:/Users/User/airflow_migration_project';
const pages = fs.readdirSync(root + '/pages').filter(f => f.endsWith('.html'));
let ok = true;
const missHtml = pages.filter(f => {
  const c = fs.readFileSync(root + '/pages/' + f, 'utf8');
  return c.indexOf('sara-kit.js') === -1;
});
if (missHtml.length) { console.log('FAIL missing script in', missHtml.join(',')); ok = false; }
else console.log('PASS all', pages.length, 'html have sara-kit script tag');

const kit = fs.readFileSync(root + '/pages/sara-kit.js', 'utf8');
const kitChecks = [
  ['VIS_FX glow', kit.includes('f-glow')],
  ['VIS_FX hue', kit.includes('f-hue')],
  ['VIS_FX invert', kit.includes('f-invert')],
  ['CATS all', kit.includes("k: 'all'")],
  ['CATS fx', kit.includes("k: 'fx'")],
  ['CATS tools', kit.includes("k: 'tools'")],
  ['CATS sys', kit.includes("k: 'sys'")],
  ['applyCat', kit.includes('function applyCat')],
  ['pauseSlides', kit.includes('pauseSlides')],
  ['hideSlides', kit.includes('hideSlides')],
  ['setSlideFx', kit.includes('setSlideFx')],
  ['getStatus', kit.includes('getStatus')],
  ['keyboard Arrow', kit.includes('ArrowRight')],
  ['flash fn', kit.includes('function flash')],
  ['SARA_KIT export', kit.includes('window.SARA_KIT')],
  ['SLIDES expanded', (kit.match(/\{ t:/g) || []).length >= 15],
];
for (const [n, v] of kitChecks) {
  if (!v) { console.log('FAIL kit', n); ok = false; }
}
if (ok) console.log('KIT_STATIC_OK');

const server = fs.readFileSync(root + '/chocolate_server/server.cjs', 'utf8');
if (server.indexOf('/sara-kit.js') === -1) { console.log('FAIL server inject'); ok = false; }
else console.log('PASS server inject sara-kit');

function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 80, path, timeout: 5000 }, res => {
      let b = '';
      res.on('data', c => b += c);
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', e => resolve({ status: 0, body: String(e) }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}

(async () => {
  const routes = ['/', '/hub', '/tools', '/timestamp', '/tododata', '/time', '/estore', '/memory'];
  let liveOk = 0;
  for (const r of routes) {
    const x = await get(r);
    const has = x.body.indexOf('/sara-kit.js') !== -1;
    console.log((has && x.status === 200 ? 'PASS' : 'FAIL'), 'live', r, 'status=' + x.status, 'kit=' + has);
    if (has && x.status === 200) liveOk++;
  }
  const kitJs = await get('/sara-kit.js');
  const kitLive = kitJs.status === 200 && kitJs.body.indexOf('VIS_FX') !== -1 && kitJs.body.indexOf('applyCat') !== -1;
  console.log(kitLive ? 'PASS' : 'FAIL', 'live /sara-kit.js status=' + kitJs.status + ' body=' + kitJs.body.length);
  if (!kitLive) ok = false;
  if (liveOk !== routes.length) ok = false;
  console.log(ok ? 'KIT_ALL_OK' : 'KIT_ALL_FAIL');
  process.exit(ok ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.521Z  |  warped 2026-12-16T04:04:31.898Z (+00:00:17.161)  |  5.0x  |  saved 17.161s  |  real 00:00:08.581  |  modelled 00:00:25.742  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
