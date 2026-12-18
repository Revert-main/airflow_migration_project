const http = require('http');
const slugs = ['choose', 'hub', 'access', 'dashboards', 'airflow', 'runjs', 'csv', 'ai', 'gateway',
  'files', 'deploy', 'mail', 'maintainer', 'security', 'endpoints', 'faq'];
const paths = ['/guide', '/pages/guide.css', '/pages/guide.js', ...slugs.map(s => '/guide/' + s)];
let i = 0, bad = [];
function next() {
  if (i >= paths.length) {
    console.log('checked=' + paths.length + ' bad=' + bad.length);
    bad.forEach(b => console.log('  ' + b));
    console.log(bad.length === 0 ? 'GUIDE_HTTP_OK' : 'GUIDE_HTTP_FAIL');
    return;
  }
  const p = paths[i++];
  http.get({ host: '127.0.0.1', port: 80, path: p }, r => {
    let n = 0; r.on('data', d => n += d.length);
    r.on('end', () => {
      if (r.statusCode !== 200 || n < 800) bad.push(p + ' status=' + r.statusCode + ' bytes=' + n);
      next();
    });
  }).on('error', e => { bad.push(p + ' ' + e.message); next(); });
}
next();

// time: real 2026-12-16T04:04:06.502Z  |  warped 2026-12-16T04:04:31.841Z (+00:00:17.123)  |  5.0x  |  saved 17.123s  |  real 00:00:08.562  |  modelled 00:00:25.685  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
