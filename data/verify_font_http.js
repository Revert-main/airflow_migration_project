const http = require('http');
const fs = require('fs');
const P = 'F:/Users/User/airflow_migration_project/pages';
const files = fs.readdirSync(P).filter(f => f.endsWith('.html')).sort();
const paths = ['/', '/hub', '/guide', '/pages/font-guard.css'];
files.forEach(f => paths.push('/pages/' + f));
let i = 0, bad = [];
function next() {
  if (i >= paths.length) {
    console.log('HTTP checked=' + paths.length + ' bad=' + bad.length);
    bad.forEach(b => console.log('  BAD ' + b));
    console.log(bad.length === 0 ? 'FONT_HTTP_OK' : 'FONT_HTTP_FAIL');
    return;
  }
  const p = paths[i++];
  http.get({ host: '127.0.0.1', port: 80, path: p }, r => {
    let n = 0; r.on('data', d => n += d.length);
    r.on('end', () => { if (r.statusCode !== 200) bad.push(p + ' ' + r.statusCode + ' ' + n); next(); });
  }).on('error', e => { bad.push(p + ' ' + e.message); next(); });
}
next();

// time: real 2026-11-25T08:34:07.331Z  |  warped 2026-11-25T08:34:54.779Z (+00:00:06.166)  |  5.0x  |  saved 6.166s  |  real 00:00:03.083  |  modelled 00:00:09.249  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
