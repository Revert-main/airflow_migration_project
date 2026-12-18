'use strict';
const http = require('node:http');
const fs = require('fs');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, headers) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: 'GET', headers: headers || { Accept: '*/*' } }, (x) => {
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
  const page = await req('/htmlcheck/history?token=' + TOK);
  ok('GET /htmlcheck/history 200', page.s === 200, 'status=' + page.s);
  ok('page content-type html', page.ct.includes('text/html'), 'ct=' + page.ct);
  ok('page has title', page.b.includes('HTML CHECK HISTORY'));
  ok('page has loadAll', page.b.includes('loadAll'));
  ok('page has exportHistory', page.b.includes('exportHistory'));
  ok('page has copyHistory', page.b.includes('copyHistory'));
  ok('page has runScan', page.b.includes('runScan'));
  ok('page has paintAll', page.b.includes('paintAll'));
  ok('page has /api/html-check/history', page.b.includes('/api/html-check/history'));
  ok('page has fixList', page.b.includes('fixList'));
  ok('page has openList', page.b.includes('openList'));
  ok('page has runTbl', page.b.includes('runTbl'));
  ok('page has limit select', page.b.includes('limitSel'));
  ok('page has filter select', page.b.includes('filterSel'));
  ok('page has search box', page.b.includes('searchBox'));
  ok('page has export btn', page.b.includes('export json'));
  ok('page has copy btn', page.b.includes('>copy<'));
  ok('page has raw json link', page.b.includes('raw json'));
  ok('page has back to console', page.b.includes("location.href='/htmlcheck'"));
  ok('page has home link', page.b.includes("location.href='/'"));
  ok('page has hub link', page.b.includes('href="/hub"'));
  ok('page has api db link', page.b.includes('href="/apidb"'));
  ok('page loads sara-kit', page.b.includes('/sara-kit.js'));
  ok('page exposes loadAll for kit', page.b.includes('window.loadAll'));
  ok('page exposes exportData for kit', page.b.includes('window.exportData'));

  const alias = await req('/html-check/history?token=' + TOK);
  ok('alias /html-check/history 200', alias.s === 200, 'status=' + alias.s);
  ok('alias same page', alias.b.includes('HTML CHECK HISTORY'));

  const pub = await req('/htmlcheck/history', { Accept: 'text/html', 'X-Forwarded-For': '203.0.113.99' });
  ok('pub no-tok 401 or gate', pub.s === 401 || pub.s === 403, 'status=' + pub.s);

  const api = await req('/api/html-check/history?token=' + TOK + '&limit=50', { Accept: '*/*' });
  let j = null;
  try { j = JSON.parse(api.b); } catch (e) {}
  ok('history endpoint 200', api.s === 200, 'status=' + api.s);
  ok('history json ok', !!(j && j.ok), 'keys=' + (j ? Object.keys(j).join(',') : ''));
  ok('history has fixes', !!(j && Array.isArray(j.fixes)), 'fixes=' + (j && j.fixes ? j.fixes.length : '?'));
  ok('history has runs', !!(j && Array.isArray(j.runs)), 'runs=' + (j && j.runs ? j.runs.length : '?'));
  ok('history has open_issues', !!(j && Array.isArray(j.open_issues)), 'open=' + (j && j.open_issues ? j.open_issues.length : '?'));
  ok('history has db path', !!(j && j.db && String(j.db).includes('ai_html_check')), 'db=' + (j && j.db));

  const main = await req('/htmlcheck?token=' + TOK);
  ok('console links history page', main.b.includes('/htmlcheck/history'));
  ok('console still has tools', main.b.includes('checkDb'));

  const kit = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\sara-kit.js', 'utf8');
  ok('kit tools has HTML History', kit.includes('HTML History') && kit.includes('/htmlcheck/history'));
  ok('kit FX_BY_PATH history', kit.includes("'/htmlcheck/history':'fx-emerald'"));
  ok('kit NO ambient', !kit.includes('saraAmbient'));
  ok('kit tools bar present', kit.includes('saraToolsBar'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('HISTORY_PAGE_FAILED=' + fail); process.exit(1); }
  console.log('HISTORY_PAGE_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.510Z  |  warped 2026-12-16T04:04:31.867Z (+00:00:17.141)  |  5.0x  |  saved 17.141s  |  real 00:00:08.570  |  modelled 00:00:25.711  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
