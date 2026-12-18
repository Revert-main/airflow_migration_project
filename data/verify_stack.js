const http = require('http');
const fs = require('fs');
const { execFileSync } = require('child_process');
const LINK = /href\s*=\s*["']\/guide["']|location\.href\s*=\s*["']\/guide["']/;
let pass = 0, fail = 0;
function add(ok, label, extra) {
  if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}
function get(path) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: 80, path }, (res) => {
      let b = '';
      res.on('data', d => { if (b.length < 3000000) b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.setTimeout(30000, () => { r.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
function j(res) { try { return JSON.parse(res.body); } catch (e) { return null; } }

(async () => {
  // --- pages ---
  let r = await get('/stack');
  add(r.status === 200 && LINK.test(r.body), 'S1 /stack 200+guide link', 'status=' + r.status);
  r = await get('/gsms');
  add(r.status === 200 && LINK.test(r.body), 'S2 /gsms alias 200', 'status=' + r.status);

  const html = (await get('/stack')).body;
  ['p-gs', 'p-ms', 'p-ps1', 'p-search', 'p-net', 'p-proj', 'p-links'].forEach((id) => {
    add(html.indexOf('id="' + id + '"') >= 0, 'S3 panel ' + id + ' present');
  });
  add(/api\/whoisthis\/search/.test(html) && /tools\/health/.test(html) && /mode-chat-api\/api\/status/.test(html) && /gs\/status/.test(html),
    'S4 page wires all 4 data sources');
  add(/stack\/projects/.test(html) && /api\/whoisthis\/channels/.test(html), 'S4b page wires projects + channels');
  add(html.indexOf('id="lnkTools"') >= 0 && html.indexOf('/opencode/chat') >= 0, 'S5 links panel lists tools');

  // --- inline script syntax ---
  const scripts = html.split('<script>').slice(1).map(s => s.split('</script>')[0]);
  let jsOk = false;
  try {
    const tmp = 'F:\\Users\\User\\airflow_migration_project\\data\\tmp\\stack_inline.js';
    fs.mkdirSync(require('path').dirname(tmp), { recursive: true });
    fs.writeFileSync(tmp, scripts.join('\n;\n'), 'utf8');
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
    fs.unlinkSync(tmp);
    jsOk = true;
  } catch (e) { console.log('   js error: ' + (e.stderr || e.message)); }
  add(jsOk, 'S6 inline JS syntax OK');

  // --- hub card ---
  r = await get('/hub');
  add(r.status === 200 && r.body.indexOf("'/stack'") >= 0, 'S7 hub card lists /stack');

  // --- data sources ---
  r = await get('/gs/status');
  const gs = j(r);
  add(r.status === 200 && gs && gs.ok === true, 'S8 /gs/status ok', 'keys=' + (gs && gs.status ? Object.keys(gs.status).length : 0));

  r = await get('/mode-chat-api/api/status');
  const ms = j(r);
  add(r.status === 200 && ms && Array.isArray(ms.modes) && ms.modes.length >= 4, 'S9 MS :8022 status', 'modes=' + (ms && ms.modes && ms.modes.join(',')));

  r = await get('/mode-chat-api/api/logs/chocolate?lines=5');
  add(r.status === 200, 'S10 MS system logs', 'status=' + r.status);

  r = await get('/tools/health');
  const th = j(r);
  add(r.status === 200 && th && Array.isArray(th.ports) && th.ports.some(p => p.port === 80 && p.listening),
    'S11 network health ports', 'n=' + (th && th.ports && th.ports.length));
  add(!!(th && th.health && th.health.ngrok_url), 'S12 ngrok url present', (th && th.health && th.health.ngrok_url) || 'none');

  r = await get('/tools/procs');
  add(r.status === 200 && j(r) && Array.isArray(j(r).lines), 'S13 procs list', 'n=' + (j(r) && j(r).lines ? j(r).lines.length : 0));

  r = await get('/api/whoisthis/web?q=' + encodeURIComponent('airflow') + '&type=wiki&limit=5');
  const wk = j(r);
  add(r.status === 200 && wk && wk.ok === true && (wk.items || []).length > 0, 'S14 online search wiki', 'n=' + (wk && wk.items ? wk.items.length : 0));

  r = await get('/api/whoisthis/web?q=' + encodeURIComponent('nodejs tutorial') + '&type=google&limit=5');
  const gg = j(r);
  add(r.status === 200 && gg && gg.ok === true, 'S15 online search web', 'n=' + (gg && gg.items ? gg.items.length : 0));

  // --- expanded: channels + multi-source search ---
  r = await get('/api/whoisthis/channels');
  const ch = j(r);
  add(r.status === 200 && ch && Array.isArray(ch.channels) && ch.channels.length >= 8, 'S16 channel list >=8', 'n=' + (ch && ch.channels ? ch.channels.length : 0));

  r = await get('/api/whoisthis/search?q=' + encodeURIComponent('server') + '&type=file&limit=5');
  const fi = j(r);
  add(r.status === 200 && fi && (fi.items || []).length > 0, 'S17 project-file search', 'n=' + (fi && fi.items ? fi.items.length : 0));

  r = await get('/api/whoisthis/search?q=' + encodeURIComponent('react') + '&type=github&limit=3');
  add(r.status === 200 && j(r) && (j(r).items || []).length > 0, 'S18 github search', 'n=' + (j(r) && j(r).items ? j(r).items.length : 0));

  r = await get('/api/whoisthis/search?type=weather&q=Bangkok');
  add(r.status === 200 && j(r) && (j(r).items || []).length > 0, 'S19 weather search', (j(r) && j(r).items && j(r).items[0] && j(r).items[0].title) || '');

  // --- projects endpoint ---
  r = await get('/stack/projects');
  const pj = j(r);
  add(r.status === 200 && pj && pj.ok === true, 'S20 /stack/projects ok', 'status=' + r.status);
  const list = (pj && pj.projects) || [];
  add(list.length >= 20, 'S21 >=20 projects listed', 'n=' + list.length);
  add(list.every(p => typeof p.name === 'string' && typeof p.files === 'number' && Array.isArray(p.tags)),
    'S22 project rows shaped', 'sample=' + (list[0] ? list[0].name + '/' + list[0].files + 'f' : 'none'));
  add(list.some(p => p.name === 'chocolate_server') && list.some(p => p.name === 'pages') && list.some(p => p.name === 'dags'),
    'S23 key projects present');
  add(list.some(p => p.page && p.page[0] === '/'), 'S24 projects map to portal pages', 'mapped=' + list.filter(p => p.page).length);

  // --- service grid source (opencode health through proxy) ---
  r = await get('/opencode-api/global/health');
  add(r.status === 200 && j(r) && j(r).healthy === true, 'S25 opencode service probe', 'v=' + (j(r) && j(r).version));

  console.log('\nRESULT ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL_PASS'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.568Z  |  warped 2026-12-16T04:04:32.039Z (+00:00:17.255)  |  5.0x  |  saved 17.255s  |  real 00:00:08.628  |  modelled 00:00:25.883  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
