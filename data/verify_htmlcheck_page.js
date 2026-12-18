'use strict';
const http = require('node:http');
const TOK = 'cr_3JegrHMRPzlMHMqzhKckiLryfUr';

function req(path, headers, method) {
  return new Promise((resolve) => {
    const r = http.request({
      host: '127.0.0.1', port: 80, path, method: method || 'GET', headers: headers || {}
    }, (x) => {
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
  const page = await req('/htmlcheck?token=' + TOK);
  ok('GET /htmlcheck 200', page.s === 200, 'status=' + page.s);
  ok('page content-type html', page.ct.includes('text/html'), 'ct=' + page.ct);
  ok('page has title', page.b.includes('AI HTML CHECK'));
  ok('page has wrap', page.b.includes('class="wrap"'));
  ok('page has fix history', page.b.includes('fix history'));
  ok('page has scan runs', page.b.includes('scan runs'));
  ok('page has files scanned', page.b.includes('files scanned'));
  ok('page has loadAll', page.b.includes('loadAll'));
  ok('page has runScan', page.b.includes('runScan'));
  ok('page has /api/html-check', page.b.includes('/api/html-check'));
  ok('page has /api/html-check/history', page.b.includes('/api/html-check/history'));
  ok('page has apiUrl', page.b.includes('function apiUrl'));
  ok('page has paintReport', page.b.includes('paintReport'));
  ok('page has pillOpen', page.b.includes('pillOpen'));
  ok('page has pillFixed', page.b.includes('pillFixed'));
  ok('page has E: db path', page.b.includes('ai_html_check.db'));
  ok('page has home link', page.b.includes("location.href='/'") || page.b.includes('href="/"'));
  ok('page has re-scan btn', page.b.includes('btnRun'));
  ok('page has issueList', page.b.includes('issueList'));
  ok('page has fixList', page.b.includes('fixList'));
  ok('page has runTbl', page.b.includes('runTbl'));
  ok('page has fileTbl', page.b.includes('fileTbl'));
  ok('page has engineLog', page.b.includes('engineLog'));
  ok('page has toasts', page.b.includes('id="toasts"'));
  ok('page has tools card', page.b.includes('tools · เครื่องมือ'));
  ok('page has checkDb', page.b.includes('function checkDb'));
  ok('page has exportReport', page.b.includes('function exportReport'));
  ok('page has copyReport', page.b.includes('function copyReport'));
  ok('page has db check btn', page.b.includes('>db check<'));
  ok('page has dbPill', page.b.includes('id="dbPill"'));
  ok('page has hub link', page.b.includes('href="/hub"'));
  ok('page has files link', page.b.includes('href="/files"'));
  ok('page has visit link', page.b.includes('href="/visit"'));
  ok('page loads sara-kit', page.b.includes('/sara-kit.js'));

  const alias = await req('/html-check?token=' + TOK);
  ok('alias /html-check 200', alias.s === 200, 'status=' + alias.s);
  ok('alias same page', alias.b.includes('AI HTML CHECK'));

  const pub = await req('/htmlcheck', { Accept: 'text/html', 'X-Forwarded-For': '203.0.113.99' });
  ok('pub no-tok 401 or gate', pub.s === 401 || pub.s === 403, 'status=' + pub.s);

  const home = await req('/?token=' + TOK);
  ok('home links /htmlcheck', home.b.includes('/htmlcheck') || home.b.includes('aiFullLink'));
  ok('home has aiFullLink', home.b.includes('id="aiFullLink"'));
  ok('home has full →', home.b.includes('full →'));

  const api = await req('/api/html-check?token=' + TOK + '&history=20', { Accept: '*/*' });
  let j = null;
  try { j = JSON.parse(api.b); } catch (e) {}
  ok('api report+history for page', !!(j && j.ok && j.report && j.history), 'status=' + api.s);
  ok('api history fixes array', !!(j && j.history && Array.isArray(j.history.fixes)), 'fixes=' + (j && j.history ? j.history.fixes.length : '?'));
  ok('api history runs array', !!(j && j.history && Array.isArray(j.history.runs)), 'runs=' + (j && j.history ? j.history.runs.length : '?'));

  const hist = await req('/api/html-check/history?token=' + TOK + '&limit=50', { Accept: '*/*' });
  ok('history endpoint 50', hist.s === 200, 'status=' + hist.s);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('HTMLCHECK_PAGE_FAILED=' + fail); process.exit(1); }
  console.log('HTMLCHECK_PAGE_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.512Z  |  warped 2026-12-16T04:04:31.872Z (+00:00:17.144)  |  5.0x  |  saved 17.144s  |  real 00:00:08.572  |  modelled 00:00:25.716  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
