const http = require('http');
function get(path, cb, retry) {
  http.get({ hostname: '127.0.0.1', port: 80, path, family: 4, timeout: 8000 }, (r) => {
    let b = '';
    r.on('data', (d) => (b += d));
    r.on('end', () => cb(r.statusCode, b));
  }).on('error', (e) => {
    if (retry > 0) setTimeout(() => get(path, cb, retry - 1), 800);
    else cb(0, String(e && e.message));
  });
}
setTimeout(() => {
  get('/', (code, body) => {
    console.log('GET /', code, 'len', String(body).length);
    console.log('has 5%', body.includes('5%'));
    console.log('has Thai under construction', body.includes('ระบบกำลังสร้าง'));
    console.log('has open preview before launch', body.includes('open preview before launch'));
    console.log('no 72%', !body.includes('72%'));
    console.log(code === 200 && body.includes('ระบบกำลังสร้าง') && body.includes('open preview before launch') ? 'HOME_OK' : 'HOME_FAIL');
  }, 5);
}, 500);

// time: real 2026-12-11T07:27:44.705Z  |  warped 2026-12-11T07:27:45.813Z (+00:00:00.477)  |  5.0x  |  saved 0.477s  |  real 00:00:00.238  |  modelled 00:00:00.715  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
