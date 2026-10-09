const fs = require('fs');
const html = fs.readFileSync('pages/estore.html', 'utf8');
const re = /<script(?![^>]*src)[^>]*>([\s\S]*?)<\/script>/gi;
let m; let i = 0; let fail = 0;
while ((m = re.exec(html)) !== null) {
  i++;
  try { new Function(m[1]); console.log('SCRIPT_' + i + '_OK len=' + m[1].length); }
  catch (e) { fail++; console.log('SCRIPT_' + i + '_FAIL ' + e.message); }
}
console.log(fail === 0 ? 'ESTORE_HTML_OK scripts=' + i : 'ESTORE_HTML_FAIL fail=' + fail);
process.exit(fail === 0 ? 0 : 1);

// time: real 2026-10-07T10:36:26.081Z  |  warped 2026-10-07T10:36:26.401Z (+00:00:00.232)  |  5.0x  |  saved 0.232s  |  real 00:00:00.116  |  modelled 00:00:00.348  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
