'use strict';
/* Compile every inline <script> of a page without running it: a syntax error
   in a served page never shows up in a node --check of the server. */
const fs = require('fs');
const file = process.argv[2] || 'pages/bot-capability.html';
const html = fs.readFileSync(file, 'utf8');
const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
let m, n = 0, bad = 0;
while ((m = re.exec(html))) {
  n++;
  try { new Function(m[1]); console.log('script ' + n + ' compiles (' + m[1].length + ' bytes)'); }
  catch (e) { bad++; console.log('script ' + n + ' SYNTAX ERROR: ' + e.message); }
}
console.log(n + ' inline script block(s), ' + bad + ' bad');
process.exit(bad ? 1 : 0);

// time: real 2026-12-26T13:03:20.176Z  |  warped 2026-12-26T13:03:20.812Z (+00:00:00.457)  |  5.0x  |  saved 0.457s  |  real 00:00:00.228  |  modelled 00:00:00.685  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
