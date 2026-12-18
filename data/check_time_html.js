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

// time: real 2026-12-16T04:04:05.139Z  |  warped 2026-12-16T04:04:27.754Z (+00:00:14.399)  |  5.0x  |  saved 14.399s  |  real 00:00:07.199  |  modelled 00:00:21.598  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
