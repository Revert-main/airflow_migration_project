const http = require('http');
function get(p) {
  return new Promise(res => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p }, x => {
      let b = ''; x.on('data', d => b += d); x.on('end', () => res({ s: x.statusCode, b }));
    });
    r.on('error', e => res({ s: 0, b: e.message }));
    r.setTimeout(20000, () => { r.destroy(); res({ s: 0, b: 'timeout' }); });
  });
}
(async () => {
  const paths = ['/hub', '/hub-old', '/airflow', '/airflow-board', '/mixed'];
  let bad = 0;
  for (const p of paths) {
    const r = await get(p);
    const moj = /[\u0E40-\u0E44]{2,}/.test(r.b) && !/[\u0E48-\u0E4B]/.test(r.b);
    const tone = (r.b.match(/[\u0E48-\u0E4B]/g) || []).length;
    const thai = (r.b.match(/[\u0E00-\u0E7F]/g) || []).length;
    const ok = r.s === 200 && tone > 0;
    if (!ok) bad++;
    console.log((ok ? 'OK   ' : 'BAD  ') + p.padEnd(16) + ' status=' + r.s +
      ' thai=' + String(thai).padEnd(6) + ' tone=' + tone);
  }
  console.log(bad === 0 ? 'MOJIBAKE_HTTP_OK' : 'MOJIBAKE_HTTP_FAIL ' + bad);
})();

// time: real 2026-12-16T04:04:06.538Z  |  warped 2026-12-16T04:04:31.951Z (+00:00:17.197)  |  5.0x  |  saved 17.197s  |  real 00:00:08.598  |  modelled 00:00:25.795  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
