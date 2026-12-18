const fs = require('fs');
const targets = process.argv.slice(2);
if (!targets.length) { console.log('usage: node check_pages_js.js pages/a.html pages/b.html'); process.exit(2); }
let fail = 0;
for (const file of targets) {
  let html;
  try { html = fs.readFileSync(file, 'utf8'); }
  catch (e) { fail++; console.log('READ_FAIL ' + file + ' ' + e.message); continue; }
  const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi;
  let m, i = 0, fileFail = 0;
  while ((m = re.exec(html)) !== null) {
    i++;
    try { new Function(m[1]); }
    catch (e) { fileFail++; fail++; console.log('FAIL ' + file + ' SCRIPT_' + i + ' ' + e.message); }
  }
  if (!fileFail) console.log('OK ' + file + ' scripts=' + i);
}
console.log(fail === 0 ? 'PAGES_JS_OK' : 'PAGES_JS_FAIL fail=' + fail);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-12-16T04:04:05.131Z  |  warped 2026-12-16T04:04:27.729Z (+00:00:14.382)  |  5.0x  |  saved 14.382s  |  real 00:00:07.191  |  modelled 00:00:21.573  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
