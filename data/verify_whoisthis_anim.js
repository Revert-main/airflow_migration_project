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
  const home = await req('/whoisthis');
  ok('GET /whoisthis 200', home.s === 200, 'status=' + home.s);
  const need = [
    ['id groundAnim', 'id="groundAnim"'],
    ['id airAnim', 'id="airAnim"'],
    ['id styleBtn', 'id="styleBtn"'],
    ['id styleBadge', 'id="styleBadge"'],
    ['cycleAnimStyle', 'function cycleAnimStyle'],
    ['applyGroundStyle', 'function applyGroundStyle'],
    ['applyAirStyle', 'function applyAirStyle'],
    ['GROUND_STYLES', 'const GROUND_STYLES'],
    ['AIR_STYLES', 'const AIR_STYLES'],
    ['GROUND_LABELS', 'const GROUND_LABELS'],
    ['AIR_LABELS', 'const AIR_LABELS'],
    ['GROUND_INTERVAL', 'const GROUND_INTERVAL'],
    ['takingoff class', 'takingoff'],
    ['landing class', 'classList.add(\'landing\')'],
    ['keyframes sneakBob', '@keyframes sneakBob'],
    ['keyframes danceSway', '@keyframes danceSway'],
    ['keyframes tiptoe', '@keyframes tiptoe'],
    ['keyframes shuffleJit', '@keyframes shuffleJit'],
    ['keyframes creepBob', '@keyframes creepBob'],
    ['keyframes jetPack', '@keyframes jetPack'],
    ['keyframes balloonDrift', '@keyframes balloonDrift'],
    ['keyframes superFly', '@keyframes superFly'],
    ['keyframes diveLoop', '@keyframes diveLoop'],
    ['keyframes orbitSway', '@keyframes orbitSway'],
    ['keyframes takeoff', '@keyframes takeoff'],
    ['keyframes landBounce', '@keyframes landBounce'],
    ['css air-zig', '#walker.fly.air-zig'],
    ['css air-jet', '#walker.fly.air-jet'],
    ['css air-balloon', '#walker.fly.air-balloon'],
    ['css air-super', '#walker.fly.air-super'],
    ['css air-dive', '#walker.fly.air-dive'],
    ['css air-orbit', '#walker.fly.air-orbit'],
    ['css anim-sneak', '#walker:not(.fly).anim-sneak'],
    ['css anim-dance', '#walker:not(.fly).anim-dance'],
    ['css anim-tiptoe', '#walker:not(.fly).anim-tiptoe'],
    ['css anim-shuffle', '#walker:not(.fly).anim-shuffle'],
    ['css anim-creep', '#walker:not(.fly).anim-creep'],
    ['css anim-walk', '#walker:not(.fly).anim-walk'],
    ['option walk', 'value="walk"'],
    ['option sneak', 'value="sneak"'],
    ['option dance', 'value="dance"'],
    ['option tiptoe', 'value="tiptoe"'],
    ['option shuffle', 'value="shuffle"'],
    ['option creep', 'value="creep"'],
    ['option hover', 'value="hover"'],
    ['option zig', 'value="zig"'],
    ['option jet', 'value="jet"'],
    ['option balloon', 'value="balloon"'],
    ['option super', 'value="super"'],
    ['option dive', 'value="dive"'],
    ['option orbit', 'value="orbit"'],
    ['whoGroundAnim store', 'whoGroundAnim'],
    ['whoAirAnim store', 'whoAirAnim'],
    ['startWalk uses GROUND_INTERVAL', 'GROUND_INTERVAL[groundStyle]'],
    ['toggleFly applyAirStyle', 'applyAirStyle(airStyle)'],
    ['toggleFly applyGroundStyle', 'applyGroundStyle(groundStyle)'],
  ];
  for (const [n, s] of need) {
    const hit = home.b.indexOf(s) !== -1;
    ok(n, hit);
  }
  console.log(pass + '/' + (pass + fail) + (fail ? ' ANIM_FAIL' : ' ANIM_OK'));
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.589Z  |  warped 2026-12-16T04:04:32.102Z (+00:00:17.297)  |  5.0x  |  saved 17.297s  |  real 00:00:08.649  |  modelled 00:00:25.946  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
