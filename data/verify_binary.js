const http = require('http');
const TOKEN = 'sara-580e0344403d852b3eed9c209c1739ba';
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS', n, d || ''); }
  else { fail++; console.log('FAIL', n, d || ''); }
}
function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ hostname: '127.0.0.1', port: 80, path, family: 4, timeout: 8000 }, r => {
      let b = '';
      r.on('data', d => b += d);
      r.on('end', () => resolve({ status: r.statusCode, body: b, json: (() => { try { return JSON.parse(b); } catch (e) { return null; } })() }));
    });
    req.on('error', e => resolve({ status: 0, body: String(e), json: null }));
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout', json: null }); });
  });
}
const t = encodeURIComponent(TOKEN);
(async () => {
  const page = await get('/binary?token=' + t);
  ok('GET /binary 200', page.status === 200, 'status=' + page.status);
  ok('page has apiUrl token', page.body.includes('apiUrl'));
  ok('page has extractMeta', page.body.includes('extractMeta'));
  ok('page has extractCode', page.body.includes('extractCode'));
  ok('page has null-safe links', page.body.includes('Array.isArray(d.links)'));
  ok('page has sara-kit', page.body.includes('/sara-kit.js'));
  ok('page has token boot', page.body.includes('__SARA_TOKEN__'));

  const data = await get('/bin/data?token=' + t);
  ok('GET /bin/data 200', data.status === 200, 'status=' + data.status);
  ok('data json ok', data.json && data.json.ok === true, JSON.stringify({ empty: data.json && data.json.empty, page: !!(data.json && data.json.page), links: data.json && (data.json.links||[]).length }));

  const extract = await get('/bin/extract?token=' + t);
  ok('GET /bin/extract 200', extract.status === 200 && extract.json && extract.json.ok, 'status=' + extract.status);

  const code = await get('/bin/extract-code?token=' + t);
  ok('GET /bin/extract-code 200', code.status === 200 && code.json && code.json.ok, 'status=' + code.status);

  const data2 = await get('/bin/data?token=' + t);
  ok('data has arrays', data2.json && Array.isArray(data2.json.links) && Array.isArray(data2.json.headings) && Array.isArray(data2.json.images), 'links=' + (data2.json && (data2.json.links||[]).length));

  const icons = await get('/sara-icons.js');
  ok('sara-icons 200', icons.status === 200 && icons.body.includes('window.SI'));

  const hub = await get('/hub?token=' + t);
  ok('hub links binary', hub.body.includes('/binary'));

  console.log('----');
  console.log('PASS=' + pass, 'FAIL=' + fail);
  console.log(fail === 0 ? 'BINARY_OK' : 'BINARY_FAIL');
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.472Z  |  warped 2026-12-16T04:04:31.752Z (+00:00:17.064)  |  5.0x  |  saved 17.064s  |  real 00:00:08.532  |  modelled 00:00:25.596  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
