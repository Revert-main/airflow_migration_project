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
  ok('kit has NO ambient saraAmbient', !kit.includes('saraAmbient'));
  ok('kit has NO amesh', !kit.includes('amesh'));
  ok('kit has NO anoise', !kit.includes('anoise'));
  ok('kit has tools bar CSS', kit.includes('#saraToolsBar'));
  ok('kit injects saraToolsBar', kit.includes("id = 'saraToolsBar'") || kit.includes('saraToolsBar'));
  ok('kit tools bar has home', kit.includes('⌂ home') || kit.includes('class="home"'));
  ok('kit tools bar has refresh', kit.includes('saraTbReload') || kit.includes('↻ refresh'));
  ok('kit tools bar has copy', kit.includes('saraTbCopy') || kit.includes('⧉ copy'));
  ok('kit tools bar has export', kit.includes('saraTbExport') || kit.includes('⤓ export'));
  ok('kit tools bar has hub', kit.includes('href="/hub"'));
  ok('kit tools bar has tools', kit.includes('href="/tools"'));
  ok('kit tools bar has apidb', kit.includes('href="/apidb"'));
  ok('kit pageReload fn', kit.includes('function pageReload'));
  ok('kit pageCopy fn', kit.includes('function pageCopy'));
  ok('kit pageExport fn', kit.includes('function pageExport'));
  ok('kit toolsToast', kit.includes('toolsToast'));
  ok('kit still SARA_KIT', kit.includes('window.SARA_KIT'));
  ok('kit still Tool dock', kit.includes('Tool Dock'));

  let allKit = 0;
  for (const p of PAGES) {
    const r = await req(p + (p === '/' ? '' : '?token=' + TOK));
    const hasKit = (r.b || '').includes('/sara-kit.js');
    ok('page ' + p + ' 200+kit', r.s === 200 && hasKit, 'status=' + r.s + ' kit=' + hasKit);
    if (hasKit) allKit++;
  }
  ok('all pages load sara-kit', allKit === PAGES.length, allKit + '/' + PAGES.length);

  // home hard checks — tools bar is runtime, but kit must be present
  const home = await req('/?token=' + TOK);
  ok('home has sara-kit', home.b.includes('/sara-kit.js'));
  ok('home still freeBanner', home.b.includes('freeBanner') || home.b.includes('FREE ALL'));

  // htmlcheck/apidb still work with their own tools
  const hc = await req('/htmlcheck?token=' + TOK);
  ok('htmlcheck has own tools', hc.b.includes('tools · เครื่องมือ') && hc.b.includes('checkDb'));
  const ap = await req('/apidb?token=' + TOK);
  ok('apidb has own tools', ap.b.includes('tools ·') && ap.b.includes('/api/db'));

  console.log('----');
  console.log('PASS=' + pass + ' FAIL=' + fail);
  if (fail) { console.log('TOOLS_BAR_FAILED=' + fail); process.exit(1); }
  console.log('TOOLS_BAR_OK');
})().catch((e) => { console.error('FATAL', e); process.exit(1); });

// time: real 2026-12-16T04:04:06.581Z  |  warped 2026-12-16T04:04:32.079Z (+00:00:17.282)  |  5.0x  |  saved 17.282s  |  real 00:00:08.641  |  modelled 00:00:25.923  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
