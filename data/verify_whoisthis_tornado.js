'use strict';
const http = require('node:http');
function req(path) {
  return new Promise((resolve) => {
    const r = http.request({ host: '127.0.0.1', port: 80, path, method: 'GET' }, (x) => {
      let b = '';
      x.on('data', (c) => b += c);
      x.on('end', () => resolve({ s: x.statusCode, b }));
    });
    r.on('error', (e) => resolve({ s: 0, b: e.message }));
    r.setTimeout(20000, () => r.destroy(new Error('timeout')));
    r.end();
  });
}
let pass = 0, fail = 0;
function ok(n, c, d) {
  if (c) { pass++; console.log('PASS ' + n + (d ? ' · ' + d : '')); }
  else { fail++; console.log('FAIL ' + n + (d ? ' · ' + d : '')); }
}
(async () => {
  const page = await req('/whoisthis');
  ok('GET /whoisthis 200', page.s === 200, 'status=' + page.s);
  const need = [
    ['tornadoBtn', 'id="tornadoBtn"'],
    ['walkerTornado fn', 'function walkerTornado'],
    ['tornado class', "classList.add('tornado')"],
    ['tornado busy guard', 'tornadoBusy'],
    ['keyframes tornadoSpin', '@keyframes tornadoSpin'],
    ['keyframes tornadoSvg', '@keyframes tornadoSvg'],
    ['keyframes tornadoFunnel', '@keyframes tornadoFunnel'],
    ['keyframes tornadoRing', '@keyframes tornadoRing'],
    ['keyframes tornadoWind', '@keyframes tornadoWind'],
    ['css walker.tornado', '#walker.tornado'],
    ['css tornadoFx', '.tornadoFx'],
    ['css funnel', '.tornadoFx .funnel'],
    ['css ring', '.tornadoFx .ring'],
    ['html tornadoFx', 'class="tornadoFx"'],
    ['html funnel', 'class="funnel"'],
    ['chat --tornado', "cmd === 'tornado'"],
    ['chat storm alias', "cmd === 'storm'"],
    ['chat พายุ alias', "cmd === 'พายุ'"],
    ['help lists tornado', '--tornado'],
    ['btn label พายุ', '🌪️ พายุ'],
  ];
  for (const [n, s] of need) ok(n, page.b.indexOf(s) !== -1);
  console.log(pass + '/' + (pass + fail) + (fail ? ' TORNADO_FAIL' : ' TORNADO_OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.593Z  |  warped 2026-12-16T04:04:32.115Z (+00:00:17.306)  |  5.0x  |  saved 17.306s  |  real 00:00:08.653  |  modelled 00:00:25.959  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
