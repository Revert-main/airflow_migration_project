const http = require('http');

let pass = 0, fail = 0;
function get(path) {
  return new Promise((resolve) => {
    const req = http.get({ host: '127.0.0.1', port: 80, path }, (res) => {
      let b = '';
      res.on('data', (d) => { if (b.length < 600000) b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b, headers: res.headers }));
    });
    req.on('error', (e) => resolve({ status: 0, body: e.message }));
    req.setTimeout(15000, () => { req.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}
function post(path, obj) {
  return new Promise((resolve) => {
    const data = JSON.stringify(obj);
    const req = http.request({ host: '127.0.0.1', port: 80, path, method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Content-Length': Buffer.byteLength(data) } }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => {
        let j = null; try { j = JSON.parse(b); } catch (e) {}
        resolve({ status: res.statusCode, json: j, body: b });
      });
    });
    req.on('error', (e) => resolve({ status: 0, json: null, body: e.message }));
    req.setTimeout(150000, () => { req.destroy(); resolve({ status: 0, json: null, body: 'timeout' }); });
    req.write(data);
    req.end();
  });
}
function chk(name, cond, detail) {
  if (cond) { pass++; console.log('PASS ' + name + (detail ? ' · ' + detail : '')); }
  else { fail++; console.log('FAIL ' + name + (detail ? ' · ' + detail : '')); }
}

(async () => {
  // 1. pages serve
  let r = await get('/airflow');
  chk('GET /airflow', r.status === 200 && /AIRFLOW/.test(r.body), 'status=' + r.status);
  r = await get('/runjs');
  chk('GET /runjs', r.status === 200 && /JS RUNNER/.test(r.body), 'status=' + r.status);
  r = await get('/apidb');
  chk('GET /apidb has csv demo', r.status === 200 && /usa_names\.csv/.test(r.body), 'status=' + r.status);
  r = await get('/hub');
  chk('GET /hub links airflow+runjs', r.status === 200 && /\/airflow/.test(r.body) && /\/runjs/.test(r.body), 'status=' + r.status);

  // 1b. guide page (bilingual)
  r = await get('/guide');
  chk('GET /guide', r.status === 200 && /GUIDE/.test(r.body), 'status=' + r.status + ' bytes=' + r.body.length);
  chk('guide has TH content', /วิธีใช้งาน/.test(r.body) && /เข้าใช้ portal/.test(r.body), '');
  chk('guide has EN content', /Access the portal/.test(r.body) && /Step-by-step/.test(r.body), '');
  chk('guide sections 1-7', /id="access"/.test(r.body) && /id="airflow"/.test(r.body) && /id="runjs"/.test(r.body) && /id="csv"/.test(r.body) && /id="maintainer"/.test(r.body) && /id="gateway"/.test(r.body) && /id="endpoints"/.test(r.body) && /class="num">7</.test(r.body), '');
  chk('guide lang toggle', /setLang\('both'\)/.test(r.body) && /data-lang="th"/.test(r.body), '');
  r = await get('/howto');
  chk('GET /howto alias', r.status === 200 && /GUIDE/.test(r.body), 'status=' + r.status);
  r = await get('/help');
  chk('GET /help alias', r.status === 200 && /GUIDE/.test(r.body), 'status=' + r.status);
  r = await get('/hub');
  chk('hub links /guide', /\/guide/.test(r.body) && /วิธีใช้งาน/.test(r.body), 'status=' + r.status);

  // 2. airflow version
  r = await post('/api/airflow/run', { cmd: 'version' });
  chk('airflow version', r.status === 200 && r.json && r.json.ok && r.json.parsed && r.json.parsed.version === '3.3.1',
    'status=' + r.status + ' v=' + (r.json && r.json.parsed && r.json.parsed.version) + ' ms=' + (r.json && r.json.ms));

  // 3. scan default dags
  r = await post('/api/airflow/run', { cmd: 'scan', path: 'F:\\Users\\User\\airflow_migration_project\\dags' });
  chk('airflow scan', r.status === 200 && r.json && r.json.parsed && r.json.parsed.files >= 7,
    'status=' + r.status + ' files=' + (r.json && r.json.parsed && r.json.parsed.files) + ' issues=' + (r.json && r.json.parsed && r.json.parsed.issues));

  // 4. dagbag
  r = await post('/api/airflow/run', { cmd: 'dagbag' });
  chk('airflow dagbag', r.status === 200 && r.json && r.json.parsed && r.json.parsed.dag_count >= 7 && r.json.parsed.import_errors === 0,
    'status=' + r.status + ' dags=' + (r.json && r.json.parsed && r.json.parsed.dag_count) + ' errs=' + (r.json && r.json.parsed && r.json.parsed.import_errors) + ' ms=' + (r.json && r.json.ms));

  // 5. bad path rejected
  r = await post('/api/airflow/run', { cmd: 'scan', path: 'Z:\\nope\\nowhere' });
  chk('airflow bad path rejected', r.status === 400, 'status=' + r.status);

  // 6. bad cmd rejected
  r = await post('/api/airflow/run', { cmd: 'rm-rf' });
  chk('airflow bad cmd rejected', r.status === 400, 'status=' + r.status);

  // 7. run-js hello
  r = await post('/api/run-js', { code: "console.log('hello-' + (40+2));" });
  chk('run-js hello', r.status === 200 && r.json && r.json.ok && /hello-42/.test(r.json.out),
    'status=' + r.status + ' out=' + JSON.stringify(r.json && r.json.out));

  // 8. run-js timeout kill
  r = await post('/api/run-js', { code: 'while(true){}', timeout_ms: 1000 });
  chk('run-js timeout kill', r.status === 200 && r.json && r.json.timed_out === true,
    'status=' + r.status + ' timed_out=' + (r.json && r.json.timed_out) + ' ms=' + (r.json && r.json.ms));

  // 9. run-js error exit
  r = await post('/api/run-js', { code: 'throw new Error("boom");' });
  chk('run-js throw -> exit!=0', r.status === 200 && r.json && r.json.exit !== 0 && /boom/.test(r.json.out),
    'status=' + r.status + ' exit=' + (r.json && r.json.exit));

  // 10. run-js empty rejected
  r = await post('/api/run-js', { code: '' });
  chk('run-js empty rejected', r.status === 400, 'status=' + r.status);

  // 11. usa-names csv
  r = await get('/api/data/usa-names');
  chk('usa-names csv', r.status === 200 && /state,gender,year,name,number/.test(r.body) && r.body.split('\n').length > 500,
    'status=' + r.status + ' bytes=' + r.body.length);

  // 12. regression: core pages still up
  r = await get('/api/whoisthis/status');
  chk('regression whoisthis status', r.status === 200, 'status=' + r.status);
  r = await get('/mail');
  chk('regression /mail', r.status === 200, 'status=' + r.status);
  r = await get('/hub');
  chk('regression /hub', r.status === 200, 'status=' + r.status);

  console.log('\nRESULT ' + pass + '/' + (pass + fail) + (fail ? ' · FAIL=' + fail : ' · ALL OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.540Z  |  warped 2026-12-16T04:04:31.957Z (+00:00:17.201)  |  5.0x  |  saved 17.201s  |  real 00:00:08.600  |  modelled 00:00:25.801  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
