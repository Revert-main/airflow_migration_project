'use strict';
const fs = require('fs');
let fail = 0;
for (const f of ['mail.html', 'whatisthis.html']) {
  const s = fs.readFileSync('F:\\Users\\User\\airflow_migration_project\\pages\\' + f, 'utf8');
  const checks = [
    ['no openOAuth google call', !s.includes("openOAuth('google')")],
    ['no openOAuth microsoft call', !s.includes("openOAuth('microsoft')")],
    ['no kids_oauth_login popup', !s.includes('kids_oauth_login')],
    ['no btnGoogle', !s.includes('id="btnGoogle"')],
    ['no btnOutlook', !s.includes('id="btnOutlook"')],
    ['no old same-tab href oauth', !s.includes("onclick=\"location.href='/mail/oauth/google'\"")]
  ];
  for (const [name, ok] of checks) {
    if (ok) console.log('PASS ' + f + ' · ' + name);
    else { console.log('FAIL ' + f + ' · ' + name); fail++; }
  }
}
console.log('----');
console.log(fail === 0 ? 'POPUP_OK' : 'POPUP_FAIL=' + fail);
process.exit(fail ? 1 : 0);

// time: real 2026-12-16T04:04:05.135Z  |  warped 2026-12-16T04:04:27.740Z (+00:00:14.390)  |  5.0x  |  saved 14.390s  |  real 00:00:07.195  |  modelled 00:00:21.585  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
