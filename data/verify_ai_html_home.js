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
  const home = await req('/');
  ok('GET / 200', home.s === 200, 'status=' + home.s);
  ok('home has aiCheckCard', home.b.includes('id="aiCheckCard"'));
  ok('home has aiStat', home.b.includes('id="aiStat"'));
  ok('home has aiRunBtn', home.b.includes('aiRunBtn'));
  ok('home has loadAiHtmlCheck', home.b.includes('loadAiHtmlCheck'));
  ok('home has runAiHtmlCheck', home.b.includes('runAiHtmlCheck'));
  ok('home has /api/html-check', home.b.includes('/api/html-check'));
  ok('home has AI html check', home.b.includes('AI html check'));
  ok('home has paintAiCheck', home.b.includes('paintAiCheck'));
  ok('home has toast on AI errors', home.b.includes('AI HTML check'));
  ok('home has aiHist', home.b.includes('id="aiHist"'));
  ok('home has aiBadges', home.b.includes('id="aiBadges"'));
  ok('home has paintAiHist', home.b.includes('paintAiHist'));
  ok('home has fix history UI', home.b.includes('fix history'));
  ok('home has E: db badge', home.b.includes('ai_html_check.db'));
  ok('home has aiHistPoll via report+history', home.b.includes('/api/html-check?history='));
  ok('home db link → /htmlcheck/history', home.b.includes('href="/htmlcheck/history"') && home.b.includes('aiHistLink'));
  ok('home db link not raw json', !/aiHistLink[^>]*href="\/api\/html-check\/history/.test(home.b));
  ok('home still history poll string', home.b.includes('history=20') || home.b.includes('history=50'));
  ok('home history=20 poll', home.b.includes('history=20') || home.b.includes('/api/html-check?history'));

  const api1 = await req('/api/html-check?token=' + TOK + '&history=20', { Accept: '*/*' });
  ok('html-check pub+tok 200', api1.s === 200, 'status=' + api1.s);
  let j = null;
  try { j = JSON.parse(api1.b); } catch (e) {}
  ok('html-check json ok', !!(j && j.ok), 'keys=' + (j ? Object.keys(j).join(',') : 'none'));
  ok('html-check has report', !!(j && j.report && j.report.files && j.report.files.length > 0),
    'scanned=' + (j && j.report ? j.report.scanned : '?'));
  ok('html-check status field', !!(j && j.report && ['PASS', 'WARN', 'FAIL'].includes(j.report.status)),
    'status=' + (j && j.report ? j.report.status : '?'));
  ok('html-check files sample', !!(j && j.report && j.report.files.some(f => f.file && f.file.endsWith('.html'))),
    'first=' + (j && j.report && j.report.files[0] ? j.report.files[0].file : '?'));
  ok('html-check has issues array', !!(j && j.report && Array.isArray(j.report.issues)));
  ok('html-check has history', !!(j && j.history && j.history.ok !== false),
    'history=' + (j && j.history ? JSON.stringify({ open: j.history.open, total_fixed: j.history.total_fixed, exists: j.history.exists }) : 'none'));
  ok('html-check history E: db', !!(j && j.history && String(j.history.db || '').includes('E:\\whoisthis_db')),
    'db=' + (j && j.history ? j.history.db : '?'));
  ok('html-check report.history', !!(j && j.report && j.report.history && j.report.history.db),
    'open=' + (j && j.report && j.report.history ? j.report.history.open : '?') +
    ' fixed=' + (j && j.report && j.report.history ? j.report.history.fixed_count : '?') +
    ' total=' + (j && j.report && j.report.history ? j.report.history.total_fixed : '?'));
  ok('html-check history arrays', !!(j && j.history && Array.isArray(j.history.fixes) && Array.isArray(j.history.runs)),
    'fixes=' + (j && j.history ? (j.history.fixes || []).length : '?') +
    ' runs=' + (j && j.history ? (j.history.runs || []).length : '?'));

  const histApi = await req('/api/html-check/history?token=' + TOK + '&limit=20', { Accept: '*/*' });
  ok('html-check history 200', histApi.s === 200, 'status=' + histApi.s);
  let hj = null;
  try { hj = JSON.parse(histApi.b); } catch (e) {}
  ok('html-check history json', !!(hj && hj.ok), 'keys=' + (hj ? Object.keys(hj).join(',') : 'none'));
  ok('html-check history fields', !!(hj && typeof hj.total_fixed === 'number' && Array.isArray(hj.fixes)),
    'total_fixed=' + (hj ? hj.total_fixed : '?') + ' fixes=' + (hj && hj.fixes ? hj.fixes.length : '?'));

  const api0 = await req('/api/html-check', { Accept: '*/*' });
  ok('html-check LAN 200', api0.s === 200, 'status=' + api0.s);

  const pubApi = await req('/api/html-check', {
    Accept: '*/*',
    'X-Forwarded-For': '203.0.113.99'
  });
  ok('html-check pub no-tok 401', pubApi.s === 401, 'status=' + pubApi.s);

  const run = await req('/api/html-check/run?token=' + TOK, { Accept: '*/*' }, 'POST');
  ok('html-check run POST 200', run.s === 200, 'status=' + run.s + ' body=' + run.b.slice(0, 140));
  const runGet = await req('/api/html-check/run?token=' + TOK, { Accept: '*/*' }, 'GET');
  ok('html-check run GET 200', runGet.s === 200, 'status=' + runGet.s);

  // wait briefly then re-read
  await new Promise(r => setTimeout(r, 1500));
  const again = await req('/api/html-check?token=' + TOK, { Accept: '*/*' });
  let j2 = null;
  try { j2 = JSON.parse(again.b); } catch (e) {}
  ok('html-check still readable after run', !!(j2 && j2.ok), 'running=' + (j2 ? j2.running : '?'));
  ok('report scanned >= 20', !!(j2 && j2.report && j2.report.scanned >= 20),
    'scanned=' + (j2 && j2.report ? j2.report.scanned : '?'));

  // home regression
  ok('home freeBanner still', home.b.includes('freeBanner') || home.b.includes('FREE ALL SERVER'));
  ok('home buildPct still', home.b.includes('buildPct'));
  ok('home loadBuild still', home.b.includes('loadBuild'));

  // codex still fileAuth
  const g = await req('/codex?token=' + TOK, {
    Accept: 'text/html',
    'X-Forwarded-For': '203.0.113.99'
  });
  ok('codex pub+tok 200 or gate', g.s === 200 || g.s === 401, 'status=' + g.s);

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('AI_HTML_HOME_FAILED=' + fail); process.exit(1); }
  console.log('AI_HTML_HOME_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.468Z  |  warped 2026-12-16T04:04:31.740Z (+00:00:17.056)  |  5.0x  |  saved 17.056s  |  real 00:00:08.528  |  modelled 00:00:25.584  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
