'use strict';
/* Time-warp test for the dynamic LAN IP resolver. The point is not that the IP
   equals any particular literal - it is that the value comes from the live
   default route, has a plausible shape, and is stable across the short cache. */

const assert = require('assert');
const lan = require('./lan_ip.cjs');

const a = lan.refresh();
const b = lan.current();
assert(a && b, 'resolver must return a value on this Windows host');
assert(/^\d+\.\d+\.\d+\.\d+$/.test(a.ip), 'IPv4 shape: ' + a.ip);
assert(a.ip !== '127.0.0.1', 'must not be loopback: ' + a.ip);
assert(!/^169\.254\./.test(a.ip), 'must not be APIPA: ' + a.ip);
assert(a.gateway && /^\d+\.\d+\.\d+\.\d+$/.test(a.gateway), 'gateway present');
assert(a.interfaceIndex > 0, 'interface index present');
assert.strictEqual(b.ip, a.ip, 'cache must be stable within TTL');
assert.strictEqual(lan.url(80), 'http://' + a.ip + ':80', 'URL uses measured IP');
assert(!(JSON.stringify(a).includes('192.168.1.10') && a.ip !== '192.168.1.10'), 'must not echo stale literal');
console.log(JSON.stringify({ ok: true, measured: a, cached: b.ip, url: lan.url(80) }));

// time: real 2026-12-11T07:27:45.023Z  |  warped 2026-12-11T07:27:46.767Z (+00:00:01.113)  |  5.0x  |  saved 1.113s  |  real 00:00:00.556  |  modelled 00:00:01.669  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
