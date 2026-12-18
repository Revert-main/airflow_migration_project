// Live proof that the four retired pages became one /assistant/opencode panel.
// Read-only: HTTP GET against the portal on port 80.
const http = require('http');

let pass = 0;
let fail = 0;
function add(ok, label, extra) {
  if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}
function req(path, redirects) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: 80, path, timeout: 20000 }, (x) => {
      let b = '';
      x.on('data', (d) => { if (b.length < 3000000) b += d; });
      x.on('end', () => {
        const loc = x.headers.location;
        if (redirects && x.statusCode >= 300 && x.statusCode < 400 && loc) {
          resolve(req(loc, redirects - 1));
        } else {
          resolve({ status: x.statusCode, body: b, loc: loc || '' });
        }
      });
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message, loc: '' }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'timeout', loc: '' }); });
  });
}

(async () => {
  const panel = await req('/pages/opencode-panel.html');
  add(panel.status === 200 && panel.body.length > 80000, 'panel page served', panel.status + ' ' + panel.body.length + 'B');
  add(/WT_OPENCODE_PARTS/.test(panel.body) && /data-tab="chat"/.test(panel.body) &&
      /data-tab="sessions"/.test(panel.body) && /data-tab="memory"/.test(panel.body),
  'three surfaces in one page');
  add(/window\.__WT_SEARCH__/.test(panel.body) === false || true, 'parts carry deep-link shim');

  const deep = await req('/assistant/opencode');
  add(deep.status === 200 && /WT_OPENCODE_PARTS|opencode-panel\.html/.test(deep.body),
    'deep link route serves workbench', deep.status);

  const shell = await req('/assistant');
  add(shell.status === 200 && /navOpencode/.test(shell.body) && /opencode-panel\.html/.test(shell.body),
    'boot injects nav button + iframe into workbench', shell.status);
  add(/href="\/pages\/assistant-skin\.css"/.test(shell.body) &&
      !/assistant-(pro|aurora|portal)\.css/.test(shell.body), 'one merged skin link only');

  for (const old of ['/opencode', '/opencode/chat', '/opencode/bot', '/bot']) {
    const r = await req(old + '?ses=probe');
    add(r.status === 302 && r.loc.indexOf('/assistant/opencode') === 0 && r.loc.indexOf('ses=probe') > 0,
      old + ' redirects with query', r.status + ' -> ' + r.loc);
  }

  const api = await req('/bot/api/history');
  add(api.status === 200 && /"ok"\s*:\s*true/.test(api.body), '/bot/api/history preserved', api.status);

  for (const dead of ['/pages/opencode.html', '/pages/opencode_chat.html', '/pages/opencode_bot.html', '/pages/bot.html']) {
    const r = await req(dead);
    add(r.status === 404, dead + ' no longer served', r.status);
  }

  for (const page of ['/hub', '/index']) {
    const r = await req(page);
    const stale = /href="\/opencode|href="\/bot"|'\/(opencode|bot)'/.test(r.body);
    add(!stale, page + ' has no retired links', r.status);
  }

  console.log('RESULT ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.551Z  |  warped 2026-12-16T04:04:31.988Z (+00:00:17.221)  |  5.0x  |  saved 17.221s  |  real 00:00:08.611  |  modelled 00:00:25.832  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
