'use strict';
const assert = require('assert');
const mod = require(process.argv[2]);
const f = typeof mod === 'function' ? mod : mod.sumRange;
assert.strictEqual(typeof f, 'function', 'exports a function');
assert.strictEqual(f(1, 5), 15, 'sumRange(1,5)');
assert.strictEqual(f(5, 1), 15, 'reversed args');
assert.strictEqual(f(-2, 2), 0, 'negative to positive');
assert.strictEqual(f(2.9, 3.1), 5, 'non-integers floored');
assert.strictEqual(f(7, 7), 7, 'single point');
assert.strictEqual(f(-3, -1), -6, 'both negative');
assert.throws(() => f(NaN, 1), TypeError, 'NaN throws TypeError');
assert.throws(() => f(3), TypeError, 'one arg throws TypeError');
assert.throws(() => f('1', 5), TypeError, 'string throws TypeError');
console.log('easy ok');

// time: real 2026-11-25T08:34:04.717Z  |  warped 2026-11-25T08:34:46.936Z (+00:00:00.937)  |  5.0x  |  saved 0.937s  |  real 00:00:00.469  |  modelled 00:00:01.406  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
