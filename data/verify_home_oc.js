const http = require('http');
const PINNED = 'ses_f3797a6e8ffeaQVuAY7H470iI1';
function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 80, path }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 500000) b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.setTimeout(8000, () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
function json(path) {
  return get(path).then((r) => {
    try { return { status: r.status, data: JSON.parse(r.body) }; }
    catch (e) { return { status: r.status, data: null }; }
  });
}
(async () => {
  let pass = 0, fail = 0;
  const add = (ok, name, detail) => {
    if (ok) { pass++; console.log('PASS | ' + name + ' | ' + detail); }
    else { fail++; console.log('FAIL | ' + name + ' | ' + detail); }
  };

  const home = await get('/');
  add(home.status === 200, 'H1 home 200', 'status=' + home.status);

  const MARKS = [
    ['id="ocStat"', 'live status chip'],
    ['id="ocVer"', 'version chip'],
    ['id="ocSes"', 'sessions chip'],
    ['id="ocTodo"', 'pinned todos chip'],
    ['id="modGrid"', 'module grid'],
    ['href="/opencode"', 'link to real dashboard'],
    ['href="/opencode/chat"', 'link to real chat'],
    ['href="/stack"', 'link to stack'],
    ['opencode gateway', 'demo section title'],
    [':whatisTHis-V.infinity', 'pinned session name in example'],
    ['open real dashboard', 'example -> real CTA'],
    ['todos 5/5', 'example tags'],
    ["nm:'opencode'", 'module tile opencode'],
    ["nm:'Stack'", 'module tile stack'],
    ['14 tools', 'module count updated']
  ];
  for (const [m, name] of MARKS) add(home.body.includes(m), 'H2 ' + name, 'found=' + home.body.includes(m));

  const real = await get('/opencode');
  add(real.status === 200 && real.body.includes('/opencode-api'), 'H3 real dashboard 200', 'status=' + real.status);
  const chat = await get('/opencode/chat');
  add(chat.status === 200 && chat.body.includes(PINNED), 'H4 real chat defaults to pinned', 'status=' + chat.status);
  const stack = await get('/stack');
  add(stack.status === 200 && stack.body.includes('stack'), 'H5 stack 200', 'status=' + stack.status);

  const h = await json('/opencode-api/global/health');
  add(h.status === 200 && h.data && h.data.healthy === true, 'H6 gateway health via proxy', 'v=' + (h.data && h.data.version));
  const s = await json('/opencode-api/session?limit=200');
  const sarr = Array.isArray(s.data) ? s.data : (s.data && Array.isArray(s.data.data) ? s.data.data : null);
  add(s.status === 200 && Array.isArray(sarr), 'H7 session list via proxy', 'n=' + (sarr ? sarr.length : '?'));
  const t = await json('/opencode-api/session/' + PINNED + '/todo');
  const arr = Array.isArray(t.data) ? t.data : [];
  add(t.status === 200 && arr.length >= 5 && arr.filter((x) => x.status === 'completed').length === arr.length,
    'H8 pinned todos via proxy (all completed)', 'n=' + arr.length + ' completed=' + arr.filter((x) => x.status === 'completed').length);

  console.log('\nHOME_OPENCODE ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.509Z  |  warped 2026-12-16T04:04:31.863Z (+00:00:17.138)  |  5.0x  |  saved 17.138s  |  real 00:00:08.569  |  modelled 00:00:25.707  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
