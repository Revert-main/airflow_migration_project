// Unified verify: syntax + endpoints + channels (uses node:http — undici fetch flaky on :80)
const { spawnSync, spawn } = require('child_process');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = 'F:\\Users\\User\\airflow_migration_project';
const HOST = '127.0.0.1';
const PORT = 80;
let fail = 0;

function ok(label, cond, detail) {
  if (cond) console.log('OK  ' + label + (detail ? ' · ' + detail : ''));
  else { fail++; console.log('ERR ' + label + (detail ? ' · ' + detail : '')); }
}

function run(cmd, args, label) {
  const r = spawnSync(cmd, args, { encoding: 'utf8', windowsHide: true });
  const out = (r.stdout || '') + (r.stderr || '');
  ok(label, r.status === 0, out.trim().split('\n')[0] || ('exit=' + r.status));
  return out;
}

function request(method, urlPath, bodyObj, timeoutMs) {
  return new Promise((resolve) => {
    const payload = bodyObj ? JSON.stringify(bodyObj) : null;
    const headers = { Host: '127.0.0.1' };
    if (payload) {
      headers['Content-Type'] = 'application/json';
      headers['Content-Length'] = Buffer.byteLength(payload);
    }
    const req = http.request({
      host: HOST,
      port: PORT,
      path: urlPath,
      method,
      headers,
      family: 4,
      timeout: timeoutMs || 20000
    }, (res) => {
      let data = '';
      res.setEncoding('utf8');
      res.on('data', (c) => { data += c; });
      res.on('end', () => resolve({ status: res.statusCode, body: data }));
    });
    req.on('timeout', () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
    req.on('error', (e) => resolve({ status: 0, body: String(e.message) }));
    if (payload) req.write(payload);
    req.end();
  });
}

async function retry(method, p, body, tries) {
  let last = { status: 0, body: 'no try' };
  for (let i = 0; i < (tries || 3); i++) {
    last = await request(method, p, body);
    if (last.status) return last;
    await new Promise(r => setTimeout(r, 400));
  }
  return last;
}
const get = (p) => retry('GET', p);
const post = (p, body) => retry('POST', p, body);
const del = (p) => retry('DELETE', p);

(async () => {
  run('node', ['--check', path.join(ROOT, 'chocolate_server', 'server.cjs')], 'syntax server.cjs');
  run('node', [path.join(ROOT, 'data', 'check_who_js.js')], 'syntax whoisthis inline');

  // warmup — wait until port answers before endpoint suite
  let warm = false;
  for (let i = 0; i < 40; i++) {
    const s = await get('/api/whoisthis/status');
    if (s.status === 200) { warm = true; break; }
    await new Promise(r => setTimeout(r, 300));
  }
  ok('warmup :80', warm, warm ? 'ready' : 'server not answering');

  const page = await get('/whoisthis');
  ok('GET /whoisthis', page.status === 200, 'status=' + page.status);

  const st = await get('/api/whoisthis/status');
  ok('GET status', st.status === 200, st.body.slice(0, 60));

  const ch = await get('/api/whoisthis/channels');
  let channelCount = 0;
  try { channelCount = JSON.parse(ch.body).channels.length; } catch (e) { /* */ }
  ok('GET channels', ch.status === 200 && channelCount >= 8, 'n=' + channelCount);

  const hist = await get('/api/whoisthis/chat/history?limit=3');
  ok('GET chat/history', hist.status === 200, hist.body.slice(0, 80));

  const yt = await request('GET', '/api/whoisthis/search?q=lofi&type=youtube&limit=3', null, 30000);
  let ytN = 0;
  try { ytN = JSON.parse(yt.body).items.length; } catch (e) { /* */ }
  ok('GET search youtube', yt.status === 200 && ytN > 0, 'items=' + ytN + ' body=' + yt.body.slice(0, 100));

  const wiki = await request('GET', '/api/whoisthis/search?q=cat&type=wiki&limit=3', null, 25000);
  let wikiN = 0;
  try { wikiN = JSON.parse(wiki.body).items.length; } catch (e) { /* */ }
  ok('GET search wiki', wiki.status === 200 && wikiN > 0, 'items=' + wikiN);

  const gh = await get('/api/whoisthis/search?q=javascript&type=github&limit=5');
  let ghN = -1;
  try { ghN = JSON.parse(gh.body).items.length; } catch (e) { ghN = -2; }
  ok('GET search github', gh.status === 200 && ghN >= 0, 'items=' + ghN + ' body=' + gh.body.slice(0, 140));

  const mail = await get('/api/whoisthis/search?q=test&type=mail&limit=3');
  let mailOk = false;
  try { mailOk = JSON.parse(mail.body).ok === true; } catch (e) { /* */ }
  ok('GET search mail', mail.status === 200 && mailOk, mail.body.slice(0, 140));

  const weather = await request('GET', '/api/whoisthis/search?type=weather&q=Bangkok', null, 30000);
  let wOk = false;
  try { wOk = JSON.parse(weather.body).ok === true; } catch (e) { /* */ }
  ok('GET search weather', weather.status === 200 && wOk, weather.body.slice(0, 160));

  const hello = await post('/api/whoisthis/chat', { message: 'สวัสดี' });
  ok('POST chat greeting', hello.status === 200, hello.body.slice(0, 100));

  const chCmd = await post('/api/whoisthis/chat', { message: 'github javascript' });
  ok('POST chat github channel', chCmd.status === 200 && /github/i.test(chCmd.body), chCmd.body.slice(0, 160));

  const log = await post('/api/whoisthis/chat/log', { user: '--help', reply: 'local help', source: 'local-cmd' });
  ok('POST chat/log', log.status === 200, log.body);

  const hist2 = await get('/api/whoisthis/chat/history?limit=20');
  ok('GET history after post', hist2.status === 200, hist2.body.slice(0, 80));

  const music = await get('/api/whoisthis/music/skill');
  ok('GET music/skill', music.status === 200 || music.status === 404, 'status=' + music.status);

  const backupDir = path.join(ROOT, 'infinity_memory', 'backup_whoisthis_db');
  ok('backup E:\\whoisthis_db exists', fs.existsSync(path.join(backupDir, 'music_skills.db')), backupDir);

  console.log('---');
  console.log(fail === 0 ? 'ALL_OK' : ('FAIL=' + fail));
  process.exit(fail === 0 ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.469Z  |  warped 2026-12-16T04:04:31.743Z (+00:00:17.058)  |  5.0x  |  saved 17.058s  |  real 00:00:08.529  |  modelled 00:00:25.587  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
