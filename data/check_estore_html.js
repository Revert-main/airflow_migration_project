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

// time: real 2026-12-16T04:04:05.111Z  |  warped 2026-12-16T04:04:27.670Z (+00:00:14.344)  |  5.0x  |  saved 14.344s  |  real 00:00:07.171  |  modelled 00:00:21.515  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
