'use strict';
const http = require('node:http');
const fs = require('fs');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, headers, method) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: method || 'GET', headers: headers || { Accept: '*/*' } }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, ct: x.headers['content-type'] || '', b }));
    });
    r.on('error', (e) => resolve({ s: 0, ct: '', b: e.message }));
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}

let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}

(async () => {
  const page = await req('/apidb?token=' + TOK);
  ok('GET /apidb 200', page.s === 200, 'status=' + page.s);
  ok('page content-type html', page.ct.includes('text/html'), 'ct=' + page.ct);
  ok('page has title', page.b.includes('API DB'));
  ok('page has loadAll', page.b.includes('loadAll'));
  ok('page has loadTables', page.b.includes('loadTables'));
  ok('page has /api/db', page.b.includes('/api/db'));
  ok('page has dbSelect', page.b.includes('dbSelect'));
  ok('page has tblTbl', page.b.includes('tblTbl'));
  ok('page has previewTable', page.b.includes('previewTable'));
  ok('page has dashboard link', page.b.includes('href="/dashboard"'));
  ok('page has htmlcheck link', page.b.includes('href="/htmlcheck"'));
  ok('page loads sara-kit', page.b.includes('/sara-kit.js'));

  const alias = await req('/api-db?token=' + TOK);
  ok('alias /api-db 200', alias.s === 200, 'status=' + alias.s);
  ok('alias same page', alias.b.includes('API DB'));

  const pub = await req('/apidb', { Accept: 'text/html', 'X-Forwarded-For': '203.0.113.99' });
  ok('pub no-tok 401 or gate', pub.s === 401 || pub.s === 403, 'status=' + pub.s);

  const list = await req('/api/db?token=' + TOK);
  let j = null;
  try { j = JSON.parse(list.b); } catch (e) {}
  ok('GET /api/db 200', list.s === 200, 'status=' + list.s);
  ok('api/db json ok', !!(j && j.ok), 'keys=' + (j ? Object.keys(j).join(',') : ''));
  ok('api/db has dbs array', !!(j && Array.isArray(j.dbs)), 'count=' + (j && j.dbs ? j.dbs.length : '?'));
  ok('api/db found sara_sql', !!(j && j.dbs && j.dbs.some(d => d.name === 'sara_sql.db')), 'n=' + (j && j.dbs ? j.dbs.length : 0));
  ok('api/db sql_db field', !!(j && j.sql_db && String(j.sql_db).includes('sara_sql')), 'sql_db=' + (j && j.sql_db));
  ok('api/db total_tables > 0', !!(j && j.total_tables > 0), 'tables=' + (j && j.total_tables));

  const first = (j && j.dbs && j.dbs.find(d => !d.error)) || null;
  ok('at least one readable db', !!first, first ? first.name : 'none');
  if (first) {
    const tables = await req('/api/db/tables?token=' + TOK + '&path=' + encodeURIComponent(first.path));
    let t = null;
    try { t = JSON.parse(tables.b); } catch (e) {}
    ok('GET /api/db/tables 200', tables.s === 200, 'status=' + tables.s);
    ok('tables json ok', !!(t && t.ok && Array.isArray(t.tables)), 'n=' + (t && t.tables ? t.tables.length : '?'));
    ok('tables have names', !!(t && t.tables && t.tables.length && t.tables[0].name), 'first=' + (t && t.tables && t.tables[0] ? t.tables[0].name : ''));

    if (t && t.tables && t.tables.length) {
      const tn = t.tables[0].name;
      const one = await req('/api/db/table?token=' + TOK + '&path=' + encodeURIComponent(first.path) + '&name=' + encodeURIComponent(tn) + '&limit=10');
      let d = null;
      try { d = JSON.parse(one.b); } catch (e) {}
      ok('GET /api/db/table 200', one.s === 200, 'status=' + one.s);
      ok('table detail ok', !!(d && d.ok && d.table && d.table.name === tn), 'name=' + (d && d.table ? d.table.name : '?'));
      ok('table has columns array', !!(d && Array.isArray(d.columns)), 'cols=' + (d && d.columns ? d.columns.length : '?'));
      ok('table has rowCount', !!(d && (d.rowCount == null || typeof d.rowCount === 'number')), 'rows=' + (d && d.rowCount));
    }
  }

  // path traversal should 400
  const bad = await req('/api/db/tables?token=' + TOK + '&path=' + encodeURIComponent('C:\\Windows\\System32\\notadb.db'));
  ok('unsafe path rejected', bad.s === 400, 'status=' + bad.s);

  const kit = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\sara-kit.js', 'utf8');
  ok('kit tools has API DB', kit.includes('API DB') && kit.includes('/apidb'));
  ok('kit FX_BY_PATH apidb', kit.includes("'/apidb':'fx-chrome'"));

  const home = await req('/?token=' + TOK);
  ok('home still 200', home.s === 200, 'status=' + home.s);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('API_DB_FAILED=' + fail); process.exit(1); }
  console.log('API_DB_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.470Z  |  warped 2026-12-16T04:04:31.747Z (+00:00:17.061)  |  5.0x  |  saved 17.061s  |  real 00:00:08.530  |  modelled 00:00:25.591  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
