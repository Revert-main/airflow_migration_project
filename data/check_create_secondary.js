'use strict';
const fs = require('fs');
let fail = 0;
function ok(n, c, d) {
  if (c) console.log('PASS ' + n + (d ? ' · ' + d : ''));
  else { console.log('FAIL ' + n + (d ? ' · ' + d : '')); fail++; }
}
const mail = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\mail.html', 'utf8');
const home = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html', 'utf8');

ok('M1 no oauth popup leftovers', !mail.includes("openOAuth('google')") && !mail.includes('kids_oauth_login'));
ok('M2 no loadCreateHint oauth', !mail.includes('function loadCreateHint') && !mail.includes('Gmail: not configured'));
ok('M3 create form has authMsgCreate', mail.includes('id="authMsgCreate"'));
ok('M4 create green heading is sara.com', mail.includes('สร้าง email @sara.com'));
ok('M5 loadCreateHistory on create tab', mail.includes('loadCreateHistory'));
ok('M6 preview email@sara.com', mail.includes('crPreview') && mail.includes("'@sara.com'"));

ok('H1 home no createSub secondary', !home.includes('id="createSub"') && !home.includes('Secondary login: sign in with Gmail'));
ok('H2 home oauthStatusLine sara', home.includes('id="oauthStatusLine"') && home.includes('create @sara.com'));
ok('H3 home hint has mail#create', home.includes('/mail#create'));
ok('H4 home no How to login oauth', !home.includes('How to login: open popup'));

console.log('----');
console.log(fail === 0 ? 'CREATE_SECONDARY_OK' : 'CREATE_SECONDARY_FAIL=' + fail);
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.109Z  |  warped 2026-12-16T04:04:27.662Z (+00:00:14.338)  |  5.0x  |  saved 14.338s  |  real 00:00:07.169  |  modelled 00:00:21.507  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
