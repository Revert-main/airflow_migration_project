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
    r.setTimeout(15000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}

// Survey each page: find what's missing (no tools bar / no refresh / no export / no raw json / no sara-kit)
const PAGES = [
  '/', '/htmlcheck', '/apidb', '/visit', '/hub', '/tools', '/system', '/ide',
  '/files', '/memory', '/mail', '/gs', '/ps1', '/ms', '/timestamp', '/tododata',
  '/time', '/estore', '/whatisthis', '/create-token', '/lex', '/binary', '/codex',
  '/dev', '/chat', '/idchat', '/bot', '/botflow', '/codegallery', '/photobooth',
  '/mode-chat', '/ftp', '/gs-server', '/dashboard'
];

let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}

(async () => {
  const kit = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\sara-kit.js', 'utf8');
  // ambient should be gone
  ok('kit has no saraAmbient inject', !kit.includes("id = 'saraAmbient'") && !kit.includes('saraAmbient'));
  ok('kit has no amesh', !kit.includes('amesh'));
  ok('kit has no anoise', !kit.includes('anoise'));
  ok('kit has no avign', !kit.includes('avign'));
  ok('kit still SARA_KIT', kit.includes('window.SARA_KIT'));
  ok('kit still tools dock', kit.includes('Tool dock') || kit.includes('TOOLS') || kit.includes('const TOOLS'));

  const survey = [];
  for (const p of PAGES) {
    const r = await req(p + (p === '/' ? '' : (p.includes('?') ? '&' : '?') + 'token=' + TOK));
    const body = r.b || '';
    const has = {
      saraKit: body.includes('/sara-kit.js'),
      toolsBar: /saraToolsBar|class="tools|tools ·|toolbar|id="tools|quick ?tools|tool bar/i.test(body) || body.includes('sara-kit.js'),
      refresh: /saraTbReload|refresh|reload|loadAll|btnReload/i.test(body),
      exportJson: /saraTbExport|export|download.*json|copyReport/i.test(body),
      rawApi: /saraTbExport|raw json|raw report|\/api\/.*json|target="_blank".*api/i.test(body),
      backHome: /saraTb|href="\/"|location\.href='\/'|← home|⌂ home|← Home/i.test(body),
      statusDot: /status|●/i.test(body),
      // tools bar is injected by sara-kit at runtime — detect kit presence as proxy
      kitInjectedTools: body.includes('/sara-kit.js')
    };
    const missing = [];
    if (r.s !== 200) missing.push('HTTP_' + r.s);
    if (!has.saraKit) missing.push('no_sara_kit');
    if (!has.toolsBar && !has.kitInjectedTools) missing.push('no_tools_bar');
    if (!has.refresh && !has.kitInjectedTools) missing.push('no_refresh');
    if (!has.backHome && !has.kitInjectedTools) missing.push('no_home_link');
    if (!has.exportJson && !has.rawApi && !has.kitInjectedTools) missing.push('no_export_or_raw');
    survey.push({ path: p, status: r.s, has, missing, len: body.length, kit: has.kitInjectedTools });
    // pages with sara-kit get universal bar at runtime — count as covered
    const covered = has.kitInjectedTools && r.s === 200;
    if (covered && missing.every(m => m !== 'HTTP_' + r.s && m !== 'no_sara_kit')) {
      console.log('OK    ' + p + '  status=' + r.s + '  kit=1  (tools bar via sara-kit)');
    } else if (missing.length) {
      console.log('NEED  ' + p + '  missing=' + missing.join(',') + '  status=' + r.s);
    } else {
      console.log('OK    ' + p + '  status=' + r.s + '  len=' + body.length);
    }
  }

  const need = survey.filter(s => s.missing.filter(m => m !== 'no_tools_bar' && m !== 'no_refresh' && m !== 'no_home_link' && m !== 'no_export_or_raw').length > 0
    || (s.status !== 200));
  const noKit = survey.filter(s => !s.has.saraKit);
  console.log('----');
  console.log('PAGES=' + survey.length + ' NO_KIT=' + noKit.length + ' HARD_FAIL=' + need.length);
  fs.writeFileSync(
    'F:\\Users\\User\\airflow_migration_project\\data\\page_tools_survey.json',
    JSON.stringify({ at: new Date().toISOString(), pages: survey, need: need.map(n => n.path) }, null, 2)
  );
  console.log('survey → data/page_tools_survey.json');
  process.exit(0);
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.158Z  |  warped 2026-12-16T04:04:30.810Z (+00:00:16.436)  |  5.0x  |  saved 16.436s  |  real 00:00:08.218  |  modelled 00:00:24.654  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
