const http = require('http');
function req(method, path, body) {
  return new Promise((resolve) => {
    const data = body !== undefined ? JSON.stringify(body) : null;
    const r = http.request({ host: '127.0.0.1', port: 80, path, method,
      headers: data ? { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } : {} }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 400000) b += d; });
      res.on('end', () => {
        let j = null;
        try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, body: b, json: j });
      });
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message, json: null }));
    r.setTimeout(30000, () => { r.destroy(); resolve({ status: 0, body: 'timeout', json: null }); });
    if (data) r.write(data);
    r.end();
  });
}
(async () => {
  let pass = 0, fail = 0;
  const add = (ok, name, detail) => {
    if (ok) { pass++; console.log('PASS | ' + name + ' | ' + detail); }
    else { fail++; console.log('FAIL | ' + name + ' | ' + detail); }
  };

  // --- page ---
  const p = await req('GET', '/opencode/chat');
  add(p.status === 200, 'C1 chat page 200', 'status=' + p.status);
  const MARKS = [
    ['onclick="newTool()"', 'new tool button'],
    ['TOOL_TEMPLATE', 'tool brief template'],
    ['onclick="togglePs()"', 'powershell button'],
    ['id="psPanel"', 'powershell panel'],
    ['id="psCmd"', 'powershell input'],
    ['id="store"', 'storage notice bar'],
    ['id="stSrv"', 'server path line'],
    ['id="stBr"', 'browser localStorage line'],
    ['id="stMsg"', 'storage message'],
    ['ข้อมูลจะถูกเก็บไว้ตรงไหนของเครื่องผู้ใช้', 'TH storage question'],
    ['localStorage of this browser on this computer', 'per-machine wording'],
    ['loadStorage()', 'storage loader wired'],
    ['/api/run-ps', 'run-ps call'],
    ['/api/storage-paths', 'storage-paths call']
  ];
  for (const [m, n] of MARKS) add(p.body.includes(m), 'C2 ' + n, 'found=' + p.body.includes(m));

  const dash = await req('GET', '/opencode');
  add(dash.status === 200, 'C3 dashboard untouched 200', 'status=' + dash.status);

  // --- storage paths ---
  const s = await req('GET', '/api/storage-paths');
  add(s.status === 200 && s.json && s.json.ok === true, 'C4 storage-paths ok', 'status=' + s.status);
  const f = (s.json && s.json.files) || {};
  add(typeof f.prefs === 'string' && /prefs(_u\d+)?\.json$/.test(f.prefs), 'C5 prefs per-user path', 'path=' + f.prefs);
  add(typeof f.memory_backup === 'string' && /memory_backup/.test(f.memory_backup), 'C6 memory backup path', 'path=' + f.memory_backup);
  add(typeof f.search_history === 'string' && /search_history/.test(f.search_history), 'C7 search history path', 'path=' + f.search_history);
  add(typeof f.sound_lab === 'string' && /sound_lab/.test(f.sound_lab), 'C8 sound lab path', 'path=' + f.sound_lab);
  add(typeof s.json.uid === 'number', 'C9 uid present', 'uid=' + s.json.uid);
  add(typeof s.json.machine === 'string' && s.json.machine.length > 0, 'C10 server machine name', 'machine=' + s.json.machine);
  add(typeof s.json.shell_version === 'string', 'C11 shell version', 'shell=' + s.json.shell_version);
  add(typeof s.json.note === 'string' && /per-browser/.test(s.json.note), 'C12 note explains split storage', 'note ok');

  // --- powershell runner ---
  const a = await req('POST', '/api/run-ps', { cmd: '1+1' });
  add(a.status === 200 && a.json && a.json.ok === true && /2/.test(a.json.out || ''), 'C13 run-ps 1+1', 'out=' + JSON.stringify(a.json && a.json.out) + ' ms=' + (a.json && a.json.ms));
  const b = await req('POST', '/api/run-ps', { cmd: '(Get-Location).Path' });
  add(b.status === 200 && /airflow_migration_project/i.test((b.json && b.json.out) || ''), 'C14 run-ps cwd = project root', 'out=' + JSON.stringify(b.json && b.json.out));
  const th = await req('POST', '/api/run-ps', { cmd: "'สวัสดีจาก PS'" });
  add(th.status === 200 && /สวัสดีจาก PS/.test((th.json && th.json.out) || ''), 'C15 run-ps thai utf8', 'out=' + JSON.stringify(th.json && th.json.out));
  const bad = await req('POST', '/api/run-ps', { cmd: '' });
  add(bad.status === 400, 'C16 empty cmd rejected', 'status=' + bad.status);
  const t = await req('POST', '/api/run-ps', { cmd: 'Start-Sleep -Seconds 3; 1', timeout_ms: 500 });
  add(t.status === 200 && t.json && t.json.timed_out === true, 'C17 timeout enforced', 'timed_out=' + (t.json && t.json.timed_out) + ' out=' + JSON.stringify(t.json && t.json.out));

  console.log('\nOC_CHAT ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.546Z  |  warped 2026-12-16T04:04:31.974Z (+00:00:17.212)  |  5.0x  |  saved 17.212s  |  real 00:00:08.606  |  modelled 00:00:25.818  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
