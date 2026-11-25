const fs = require('fs');
const html = fs.readFileSync('pages/whoisthis.html', 'utf8');
const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi;
let m;
let i = 0;
let fail = 0;
while ((m = re.exec(html)) !== null) {
  i++;
  try {
    new Function(m[1]);
    console.log('SCRIPT_' + i + '_OK len=' + m[1].length);
  } catch (e) {
    fail++;
    console.log('SCRIPT_' + i + '_FAIL ' + e.message);
  }
}
console.log(fail === 0 ? 'HTML_JS_OK scripts=' + i : 'HTML_JS_FAIL fail=' + fail);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-11-25T08:34:05.117Z  |  warped 2026-11-25T08:34:48.136Z (+00:00:01.737)  |  5.0x  |  saved 1.737s  |  real 00:00:00.869  |  modelled 00:00:02.606  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
