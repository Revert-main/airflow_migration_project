'use strict';
const fs = require('fs');
let fail = 0;
function ok(n, c, d) {
  if (c) console.log('PASS ' + n + (d ? ' · ' + d : ''));
  else { console.log('FAIL ' + n + (d ? ' · ' + d : '')); fail++; }
}
const mail = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\mail.html', 'utf8');
const home = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\whatisthis.html', 'utf8');

ok('M1 no Gmail/Outlook create', !mail.includes('Login with Gmail') && !mail.includes('Login with Outlook') && !mail.includes("openOAuth('google')"));
ok('M2 no Continue with Google/Microsoft', !mail.includes('Continue with Google') && !mail.includes('Continue with Microsoft'));
ok('M3 has create @sara.com tab', mail.includes('create @sara.com') && mail.includes('id="tabCreate"'));
ok('M4 has crLocal + preview @sara.com', mail.includes('id="crLocal"') && mail.includes('@sara.com'));
ok('M5 has password field for create', mail.includes('id="crPass"'));
ok('M6 personal info fields', mail.includes('id="crFull"') && mail.includes('id="crHandle"') && mail.includes('id="crPhone"') && mail.includes('id="crBio"') && mail.includes('id="crAge"') && mail.includes('id="crSchool"'));
ok('M7 doCreateAccount', mail.includes('function doCreateAccount') && mail.includes('/mail/api/register'));
ok('M8 create-history box', mail.includes('createHistBox') && mail.includes('/mail/api/create-history'));
ok('M9 ID Chat link after create', mail.includes('afterIdchat') && mail.includes('/idchat'));
ok('M10 E: storage note', mail.includes('E:\\whoisthis_db\\portal'));
ok('M11 authMsgCreate', mail.includes('id="authMsgCreate"'));

ok('H1 home no Gmail/Outlook buttons', !home.includes('Login with Gmail') && !home.includes('Login with Outlook') && !home.includes('id="btnGoogle"') && !home.includes('id="btnOutlook"'));
ok('H2 home has create @sara.com', home.includes('create @sara.com') && home.includes("/mail#create"));
ok('H3 home still has btnLogin', home.includes('id="btnLogin"') && home.includes('doLogin'));
ok('H4 home no oauth popup open', !home.includes("openOAuth('google')") && !home.includes('kids_oauth_login'));

console.log('----');
console.log(fail === 0 ? 'CREATE_OAUTH_OK' : 'CREATE_OAUTH_FAIL=' + fail);
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.107Z  |  warped 2026-12-16T04:04:27.656Z (+00:00:14.333)  |  5.0x  |  saved 14.333s  |  real 00:00:07.167  |  modelled 00:00:21.500  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
