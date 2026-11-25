const fs = require('fs');
const html = fs.readFileSync('pages/time.html', 'utf8');
const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi;
let m; let i = 0; let fail = 0;
while ((m = re.exec(html)) !== null) {
  i++;
  try { new Function(m[1]); console.log('SCRIPT_' + i + '_OK len=' + m[1].length); }
  catch (e) { fail++; console.log('SCRIPT_' + i + '_FAIL ' + e.message); }
}
const has =
  /UTC-5/.test(html) && /UTC-4/.test(html) && /UTC\+7/.test(html) &&
  /primary/i.test(html) && /api\/time/.test(html) && /mainClock/.test(html);
if (!has) { fail++; console.log('TIME_HTML_FAIL missing symbols'); }
console.log(fail === 0 ? 'TIME_HTML_OK scripts=' + i : 'TIME_HTML_FAIL fail=' + fail);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-11-25T08:34:05.106Z  |  warped 2026-11-25T08:34:48.103Z (+00:00:01.716)  |  5.0x  |  saved 1.716s  |  real 00:00:00.858  |  modelled 00:00:02.574  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
