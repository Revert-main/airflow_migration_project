const fs = require('fs');
const http = require('http');
const path = require('path');
const html = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\codex.html', 'utf8');
let pass = 0, fail = 0;
function ok(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}
function get(p) {
  return new Promise(r => {
    http.get({ host: '127.0.0.1', port: 80, path: p, family: 4, timeout: 8000 }, res => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => r({ status: res.statusCode, body: b }));
    }).on('error', e => r({ status: 0, body: String(e) }));
  });
}
function post(p, bodyObj) {
  return new Promise(r => {
    const data = JSON.stringify(bodyObj);
    const req = http.request({
      host: '127.0.0.1', port: 80, path: p, method: 'POST', family: 4, timeout: 15000,
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) }
    }, res => {
      let b = '';
      res.on('data', d => b += d);
      res.on('end', () => r({ status: res.statusCode, body: b }));
    });
    req.on('error', e => r({ status: 0, body: String(e) }));
    req.write(data);
    req.end();
  });
}
(async () => {
  const page = await get('/codex');
  ok('page 200', page.status === 200, 'status=' + page.status);
  const t = page.body;

  // SI guards
  ok('SI guarded via ico', t.includes('function ico(') && t.includes('window.SI&&SI[k]'));
  ok('fillIcons uses ico', t.includes('function fillIcons') && t.includes('ico(k)'));
  ok('renderNode SI guard', t.includes("ico('folder')") && t.includes("ico('file')"));
  ok('loadTree error path', t.includes('tree error') && t.includes('apiJson(\'/codex/tree\')'));
  ok('openFile resets on error', t.includes("status.textContent='● read error'"));
  ok('apiJson + apiUrl', t.includes('function apiJson') && t.includes('function apiUrl'));
  ok('dedupe no shadow out', t.includes('function dedupeLines') && t.includes('dedupe:dedupeLines'));

  // PS panel
  ok('psIn Enter listener', t.includes("$('psIn')&&$('psIn').addEventListener"));
  ok('runPs exists', t.includes('async function runPs'));
  ok('psB64', t.includes('function psB64'));
  ok('EncodedCommand path', t.includes('EncodedCommand'));
  ok('commands/run', t.includes('/api/commands/run'));
  ok('runPsQuick', t.includes('function runPsQuick'));
  ok('at least 5 quick cmds', (t.match(/runPsQuick\(/g) || []).length >= 5);

  // Edit tools
  ok('switchTerm', t.includes('function switchTerm'));
  ok('editTool', t.includes('function editTool'));
  ok('applyEdit', t.includes('function applyEdit'));
  ok('doReplace', t.includes('function doReplace'));
  ok('needFile', t.includes('function needFile'));
  ok('edTools buttons', (t.match(/onclick="editTool\(/g) || []).length >= 10);
  ok('replaceBar', t.includes('id="replaceBar"'));
  ok('psJump edJump', t.includes('id="psJump"') && t.includes('id="edJump"'));

  // syntax
  const m = html.match(/<script>([\s\S]*?)<\/script>/);
  ok('inline script present', !!m, m ? 'len=' + m[1].length : 'missing');
  if (m) {
    try { new Function(m[1]); ok('new Function', true); }
    catch (e) { ok('new Function', false, e.message); }
    ok('no Buffer', !/\bBuffer\b/.test(m[1]));
    ok('no require', !/\brequire\s*\(/.test(m[1]));
  }

  // APIs
  ok('tree 200', (await get('/codex/tree')).status === 200);
  const read = await get('/codex/read?path=dags/example_dag.py');
  ok('read example_dag', read.status === 200 && read.body.includes('content'), 'status=' + read.status);
  const save = await post('/codex/save', { path: 'pages/__codex_probe_tmp.txt', content: 'probe\n' });
  ok('save probe', save.status === 200 && JSON.parse(save.body).ok === true, save.body.slice(0, 120));
  const saveBad = await post('/codex/save', { path: '../outside.txt', content: 'x' });
  ok('save outside rejected', saveBad.status === 400 || saveBad.status === 404, 'status=' + saveBad.status);
  const del = await post('/codex/delete', { path: 'pages/__codex_probe_tmp.txt' });
  ok('delete probe', del.status === 200, 'status=' + del.status);

  // PS run
  const ps = await post('/api/commands/run', { cmd: 'powershell -NoProfile -NonInteractive -EncodedCommand ' + (function () {
    const cmd = 'Write-Output CODEX_PS_OK';
    const bytes = new Uint8Array(cmd.length * 2);
    for (let i = 0; i < cmd.length; i++) { const c = cmd.charCodeAt(i); bytes[i * 2] = c & 0xff; bytes[i * 2 + 1] = (c >> 8) & 0xff; }
    let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
    return Buffer.from(bin, 'binary').toString('base64');
  })() });
  ok('commands/run 200', ps.status === 200, 'status=' + ps.status);
  const psJson = (() => { try { return JSON.parse(ps.body); } catch { return null; } })();
  ok('commands/run output has CODEX_PS_OK', psJson && psJson.result && String(psJson.result.output || '').includes('CODEX_PS_OK'),
    psJson ? String(psJson.result && psJson.result.output || '').slice(0, 80) : ps.body.slice(0, 80));

  // injects
  ok('i18n inject', t.includes('/i18n.js'));
  ok('sara-kit inject', t.includes('/sara-kit.js'));
  ok('sara-icons load before SI use', t.indexOf('/sara-icons.js') < t.indexOf('fillIcons'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('CODEX_DEEP_FAIL=' + fail); process.exit(1); }
  console.log('CODEX_DEEP_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:05.002Z  |  warped 2026-12-16T04:04:27.341Z (+00:00:14.123)  |  5.0x  |  saved 14.123s  |  real 00:00:07.062  |  modelled 00:00:21.185  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
