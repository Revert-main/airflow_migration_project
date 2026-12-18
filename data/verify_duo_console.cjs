// Live proof for the rebuilt /api/wt/duo/console.
// Read-only: HTTP GET against portal :80 plus local source checks.
// The console now serves the assistant-linked page; the old hands UI stays at
// /api/wt/duo/screensys. Nothing in this verifier calls the model.
const http = require('http');
const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function add(ok, label, extra) {
  if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}
function req(p) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p, timeout: 30000 }, (x) => {
      let b = '';
      x.on('data', (d) => { if (b.length < 3000000) b += d; });
      x.on('end', () => resolve({
        status: x.statusCode, body: b, csp: x.headers['content-security-policy'] || ''
      }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message, csp: '' }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'timeout', csp: '' }); });
  });
}

(async () => {
  const root = path.resolve(__dirname, '..');
  const win = (p) => fs.existsSync(p) ? p : p.replace(/^F:/i, '/mnt/f');
  const moduleSrc = fs.readFileSync(win(
    'F:/Users/User/airflow_migration_project/chocolate_server/whatisthis/index.cjs'), 'utf8');
  const pageSrc = fs.readFileSync(path.join(root, 'pages', 'duo_console.html'), 'utf8');

  add(/app\.get\(base \+ '\/console', fileAuth, duoConsolePage\)/.test(moduleSrc),
    'duo console route registered before the screensys proxy');
  add(/app\.get\(base \+ '\/screensys', fileAuth/.test(moduleSrc),
    'native hands console kept on a separate route');
  add(/app\.get\(base \+ '\/targets', fileAuth/.test(moduleSrc),
    'fixed host target route registered');
  add(/NIPIP_MINT_HOST/.test(moduleSrc), 'Mint target comes from the nipip pair');
  add(/id="assistantFrame"/.test(pageSrc) && /\/api\/wt\/search/.test(pageSrc) &&
      /\/api\/wt\/ask/.test(pageSrc), 'page source uses the assistant index and answer API');

  const targets = await req('/api/wt/duo/targets');
  let targetIds = [];
  try { targetIds = (JSON.parse(targets.body).targets || []).map((t) => t.id); } catch (_) {}
  add(targets.status === 200 && targetIds.indexOf('windows') >= 0 &&
      targetIds.indexOf('mint') >= 0, 'targets endpoint lists Windows and Mint',
      targets.status + ' ' + JSON.stringify(targetIds));

  const con = await req('/api/wt/duo/console');
  add(con.status === 200 && /Duo console/.test(con.body) &&
      /id="assistantFrame"/.test(con.body), 'console route serves the linked page',
      con.status + ' ' + con.body.length + 'B');
  add(/\/api\/wt\/search/.test(con.body) && /\/api\/wt\/ask/.test(con.body),
    'served console calls assistant knowledge APIs');

  const hands = await req('/api/wt/duo/screensys');
  add(hands.status === 200 && /screensys console/.test(hands.body),
    'native hands console still reachable', hands.status + ' ' + hands.body.length + 'B');

  const status = await req('/api/wt/duo/status');
  add(status.status === 200 && /"ok"\s*:\s*true/.test(status.body),
    'screensys status proxy still healthy', status.status);

  const csp = await req('/assistant/chat');
  add(csp.status === 200 && /192\.168\.108\.1\.nip\.io/.test(csp.csp),
    'CSP allows the fixed Mint assistant iframe', csp.status);
  add(/http:\/\/\*:4096/.test(csp.csp), 'CSP still allows the gateway models modal');

  console.log('RESULT ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.486Z  |  warped 2026-12-16T04:04:31.796Z (+00:00:17.094)  |  5.0x  |  saved 17.094s  |  real 00:00:08.546  |  modelled 00:00:25.640  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
