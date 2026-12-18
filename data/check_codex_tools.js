const http = require('http');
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
    const data = JSON.stringify(bodyObj || {});
    const req = http.request({
      host: '127.0.0.1', port: 80, path: p, method: 'POST', family: 4, timeout: 60000,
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
function ok(name, cond, detail) {
  console.log((cond ? 'PASS ' : 'FAIL ') + name + (detail ? ' · ' + detail : ''));
  return cond ? 1 : 0;
}
(async () => {
  let pass = 0, fail = 0;
  const mark = (n, c, d) => { if (ok(n, c, d)) pass++; else fail++; };

  // page + assets
  const page = await get('/codex');
  mark('GET /codex 200', page.status === 200, 'status=' + page.status);
  mark('sara-icons inject', page.body.includes('/sara-icons.js'));
  mark('sara-kit inject', page.body.includes('/sara-kit.js'));
  mark('i18n inject', page.body.includes('/i18n.js'));
  const icons = await get('/sara-icons.js');
  mark('sara-icons.js 200', icons.status === 200 && icons.body.includes('window.SI'), 'status=' + icons.status);
  const kit = await get('/sara-kit.js');
  mark('sara-kit.js 200', kit.status === 200, 'status=' + kit.status);
  const i18n = await get('/i18n.js');
  mark('i18n.js 200', i18n.status === 200, 'status=' + i18n.status);

  // core CRUD
  const tree = await get('/codex/tree');
  mark('tree 200', tree.status === 200, 'status=' + tree.status);
  const read = await get('/codex/read?path=pages/codex.html');
  mark('read 200', read.status === 200 && read.body.includes('content'), 'status=' + read.status);
  const save = await post('/codex/save', { path: 'pages/__tools_probe.txt', content: 'ok\n' });
  mark('save 200', save.status === 200 && JSON.parse(save.body).ok === true, save.body.slice(0, 100));
  const del = await post('/codex/delete', { path: 'pages/__tools_probe.txt' });
  mark('delete 200', del.status === 200, 'status=' + del.status);
  const nw = await post('/codex/new', { dir: 'pages', name: '__tools_new.txt' });
  mark('new 200', nw.status === 200, nw.body.slice(0, 100));
  if (nw.status === 200) {
    const j = JSON.parse(nw.body);
    await post('/codex/delete', { path: j.path || 'pages/__tools_new.txt' });
  }

  // tool: DAG check
  const dag = await post('/codex/dag', {
    path: 'dags/example_dag.py',
    content: 'from airflow import DAG\nwith DAG(dag_id="probe_dag", schedule="@daily") as d:\n    pass\n'
  });
  let dagOk = false, dagDetail = 'status=' + dag.status;
  try {
    const j = JSON.parse(dag.body);
    dagOk = dag.status === 200 && j.info && j.info.isDag === true && !!j.info.dagId;
    dagDetail += ' isDag=' + (j.info && j.info.isDag) + ' id=' + (j.info && j.info.dagId);
  } catch (e) { dagDetail += ' parse=' + e.message; }
  mark('dag check works', dagOk, dagDetail);

  // tool: DEBUG (py_compile) — needs venv python
  const dbg = await post('/codex/debug', { path: 'ok.py', content: 'print(1)\n' });
  let dbgOk = false, dbgDetail = 'status=' + dbg.status;
  try {
    const j = JSON.parse(dbg.body);
    dbgOk = dbg.status === 200 && j.supported === true && j.passed === true;
    dbgDetail += ' supported=' + j.supported + ' passed=' + j.passed + (j.error ? ' err=' + j.error : '');
  } catch (e) { dbgDetail += ' ' + dbg.body.slice(0, 120); }
  mark('debug py_compile pass', dbgOk, dbgDetail);

  // tool: DEBUG fail path
  const dbgBad = await post('/codex/debug', { path: 'bad.py', content: 'def (:\n' });
  let dbgBadOk = false;
  try {
    const j = JSON.parse(dbgBad.body);
    dbgBadOk = dbgBad.status === 200 && j.supported === true && j.passed === false && Array.isArray(j.errors);
  } catch (e) {}
  mark('debug fail returns errors', dbgBadOk, 'status=' + dbgBad.status);

  // tool: AI CHECK
  const ai = await post('/codex/ai', { path: 'pages/__ai_probe.js', content: 'function hello(){return 1}\n' });
  let aiOk = false, aiDetail = 'status=' + ai.status;
  try {
    const j = JSON.parse(ai.body);
    aiOk = ai.status === 200 && j.ok === true && j.report;
    aiDetail += ' report.status=' + (j.report && j.report.status) + (j.report && j.report.error ? ' err=' + j.report.error : '');
  } catch (e) { aiDetail += ' ' + ai.body.slice(0, 150); }
  mark('ai check runs', aiOk, aiDetail);
  await post('/codex/delete', { path: 'pages/__ai_probe.js' });

  // tool: PowerShell via commands/run
  const cmd = 'Write-Output CODEX_TOOLS_OK';
  const bytes = new Uint8Array(cmd.length * 2);
  for (let i = 0; i < cmd.length; i++) { const c = cmd.charCodeAt(i); bytes[i * 2] = c & 0xff; bytes[i * 2 + 1] = (c >> 8) & 0xff; }
  let bin = ''; for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  const ps = await post('/api/commands/run', { cmd: 'powershell -NoProfile -NonInteractive -EncodedCommand ' + Buffer.from(bin, 'binary').toString('base64') });
  let psOk = false, psDetail = 'status=' + ps.status;
  try {
    const j = JSON.parse(ps.body);
    psOk = ps.status === 200 && j.result && String(j.result.output || '').includes('CODEX_TOOLS_OK');
    psDetail += ' out=' + String((j.result && j.result.output) || '').slice(0, 60).replace(/\n/g, ' ');
  } catch (e) { psDetail += ' ' + ps.body.slice(0, 100); }
  mark('powershell run', psOk, psDetail);

  // menu / secondary pages that codex tools menu links to
  for (const p of ['/bot-vscode', '/lex', '/binary', '/create-token', '/', '/ide', '/files', '/ps1']) {
    const r = await get(p);
    mark('menu ' + p, r.status === 200, 'status=' + r.status);
  }
  const eur = await get('/eurlex/');
  mark('menu /eurlex/', eur.status === 200 || eur.status === 404, 'status=' + eur.status + ' (static may be 404 if empty)');

  // path deep link
  const deep = await get('/codex?path=pages/codex.html');
  mark('deep link ?path=', deep.status === 200 && deep.body.includes('bootCodex'), 'status=' + deep.status);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('CODEX_TOOLS_FAILED=' + fail); process.exit(1); }
  console.log('CODEX_TOOLS_OK');
})().catch(e => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:05.046Z  |  warped 2026-12-16T04:04:27.474Z (+00:00:14.213)  |  5.0x  |  saved 14.213s  |  real 00:00:07.106  |  modelled 00:00:21.319  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
