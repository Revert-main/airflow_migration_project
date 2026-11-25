'use strict';
const assert = require('assert');
const mod = require(process.argv[2]);
const parse = typeof mod === 'function' ? mod : mod.parseDuration;
const cases = [
    ['1h', 3600000], ['1h30m', 5400000], ['90s', 90000], ['1.5h', 5400000],
    ['2d1h', 176400000], ['500ms', 500], ['1H30M', 5400000], [' 1h 30m ', 5400000],
    ['-1h', -3600000], ['0s', 0], ['1d', 86400000], ['10m', 600000], ['1s', 1000],
    ['2.25s', 2250], ['-1h30m', -5400000], ['1m30s', 90000]
];
for (const [input, want] of cases) {
    const got = parse(input);
    assert.strictEqual(got, want, JSON.stringify(input) + ' -> ' + got + ' want ' + want);
    assert.ok(Number.isInteger(got), JSON.stringify(input) + ' is an integer ms');
}
const bad = ['', '   ', '1', '1m1', 'abc', '1x', '1h30', 'h', '-1', '100yy', '1h30mm1s'];
for (const input of bad) {
    assert.throws(() => parse(input), Error, JSON.stringify(input) + ' should throw');
}
assert.throws(() => parse('99999999999999999999d'), /safe|large|overflow/i, 'overflow throws');
console.log('hard ok');

// time: real 2026-11-25T08:34:04.721Z  |  warped 2026-11-25T08:34:46.948Z (+00:00:00.946)  |  5.0x  |  saved 0.946s  |  real 00:00:00.473  |  modelled 00:00:01.419  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
