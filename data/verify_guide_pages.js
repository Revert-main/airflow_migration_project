const http = require('http');
const ROUTES = ['/', '/visit', '/whatisthis', '/whoisthis', '/codex', '/ide', '/botflow',
  '/memory', '/mode-chat', '/hub', '/tododata', '/estore', '/photo', '/time', '/timestamp',
  '/bot', '/create-token', '/mail', '/binary', '/lex', '/files', '/tools', '/system',
  '/htmlcheck', '/htmlcheck/history', '/apidb', '/dev', '/chat', '/idchat',
  '/gs', '/ps1', '/ms', '/ftp', '/codegallery', '/gs-server', '/airflow', '/runjs', '/guide',
  '/opencode', '/opencode/chat', '/stack'];
const LINK = /href\s*=\s*["']\/guide["']|location\.href\s*=\s*["']\/guide["']/;
const GUIDE_NEW = [/GUIDE/, /id="gateway"/, /href="#gateway"/, /\/opencode\/chat/, /\/stack/, /class="num">7</];
function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 80, path }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 200000) b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.setTimeout(8000, () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
(async () => {
  let pass = 0, fail = 0;
  for (const r of ROUTES) {
    const res = await get(r);
    const isGuide = r === '/guide';
    const ok = res.status === 200 && (isGuide ? GUIDE_NEW.every((re) => re.test(res.body)) : LINK.test(res.body));
    if (ok) { pass++; console.log('PASS ' + r + (isGuide ? ' 200 + new section 6/7' : ' 200+link')); }
    else {
      fail++;
      console.log('FAIL ' + r + ' status=' + res.status +
        (isGuide ? ' missing=' + GUIDE_NEW.filter((re) => !re.test(res.body)).map(String).join(',') : ' link=' + LINK.test(res.body)));
    }
  }
  console.log('\nGUIDE_PAGES ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-11-25T08:34:07.348Z  |  warped 2026-11-25T08:34:54.829Z (+00:00:06.200)  |  5.0x  |  saved 6.200s  |  real 00:00:03.100  |  modelled 00:00:09.300  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
