'use strict';
const fs = require('fs');
let fail = 0;
function ok(n, c, d) {
  if (c) console.log('PASS ' + n + (d ? ' · ' + d : ''));
  else { console.log('FAIL ' + n + (d ? ' · ' + d : '')); fail++; }
}
const mail = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\mail.html', 'utf8');
const home = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html', 'utf8');

ok('M1 no oauth buttons to disable', !mail.includes('btnCreateGoogle') && !mail.includes('btnGoogle'));
ok('M2 no oauthCfg gate', !mail.includes("provider === 'google' ? oauthCfg"));
ok('M3 no not-configured oauth msg', !mail.includes('is not configured yet'));
ok('M4 authMsgCreate exists', mail.includes('id="authMsgCreate"'));
ok('M5 create button present not hard-disabled in HTML', mail.includes('id="btnDoCreate"') && !/id="btnDoCreate"[^>]*\sdisabled/.test(mail));

ok('H1 no home oauth buttons', !home.includes('btnGoogle') && !home.includes("openOAuth('google')"));
ok('H2 no oauthCfg gate', !home.includes("provider === 'google' ? oauthCfg"));
ok('H3 no not-configured oauth msg', !home.includes('is not configured yet'));
ok('H4 home has create @sara.com not Gmail label', home.includes('create @sara.com') && !home.includes('or login with Gmail/Outlook'));

console.log('----');
console.log(fail === 0 ? 'CLICKABLE_OK' : 'CLICKABLE_FAIL=' + fail);
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:04.649Z  |  warped 2026-12-16T04:04:26.283Z (+00:00:13.418)  |  5.0x  |  saved 13.418s  |  real 00:00:06.709  |  modelled 00:00:20.127  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
