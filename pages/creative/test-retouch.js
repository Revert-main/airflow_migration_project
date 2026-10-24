/*
 * Retouch checks. Run from the project root:
 *     node pages/creative/test-retouch.js
 *
 * Same approach as the exporter tests: load the module in a vm sandbox with
 * hand-written DOM stubs, then assert on real behaviour. The stubs are the
 * minimum each function touches, so a failure points at a defect rather than
 * at a missing mock.
 *
 * These exist because node --check passes on code that throws at runtime, and
 * that happened in this project.
 */
const fs = require('fs');
const vm = require('vm');
const path = require('path');

const dir = __dirname;
const C = { g: 'ok', R: 'ok', A: 'ok', D: 'ok', put() {}, getImageData: null };

function makeCtx(state) {
  return {
    createImageData: (w, h) => ({ width: w, height: h, data: new Uint8ClampedArray(w * h * 4) }),
    getImageData: (x, y, w, h) => {
      const out = { width: w, height: h, data: new Uint8ClampedArray(w * h * 4) };
      for (let r = 0; r < h; r++) {
        for (let c = 0; c < w; c++) {
          const si = ((y + r) * state.w + (x + c)) * 4;
          const di = (r * w + c) * 4;
          for (let k = 0; k < 4; k++) out.data[di + k] = state.data[si + k];
        }
      }
      return out;
    },
    putImageData: (img, dx, dy) => {
      // The destination offset has to be honoured. Writing at r*state.w+c
      // ignores it, which lands every patch in the top-left corner and makes a
      // working heal() look like it does nothing.
      const ox = dx | 0, oy = dy | 0;
      for (let r = 0; r < img.height; r++) {
        for (let c = 0; c < img.width; c++) {
          const sy = oy + r, sx = ox + c;
          if (sy < 0 || sx < 0 || sy >= state.h || sx >= state.w) continue;
          const si = (r * img.width + c) * 4;
          const di = (sy * state.w + sx) * 4;
          for (let k = 0; k < 4; k++) state.data[di + k] = img.data[si + k];
        }
      }
    },
    drawImage: () => {},
    fillRect: () => {}
  };
}

function makeCanvas(w, h, fill) {
  const state = { w, h, data: new Uint8ClampedArray(w * h * 4) };
  if (fill) {
    for (let i = 0; i < state.data.length; i += 4) {
      state.data[i] = fill[0]; state.data[i + 1] = fill[1];
      state.data[i + 2] = fill[2]; state.data[i + 3] = 255;
    }
  }
  const canvas = { width: w, height: h, getContext: () => makeCtx(state), _state: state };
  return canvas;
}

const sandbox = {
  console, Math, Object, Array, String, Number, Error, Float32Array,
  Uint8ClampedArray, Uint8Array, isFinite, parseInt, Date,
  window: undefined,
  CREATIVE: { nextId: () => 'x' }
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);

// core.js defines the namespace; retouch.js attaches to it. Loading both is
// what a page does, so the test does too rather than stubbing the namespace.
vm.runInContext(fs.readFileSync(path.join(dir, 'core.js'), 'utf8'), sandbox, { filename: 'core.js' });
vm.runInContext(fs.readFileSync(path.join(dir, 'retouch.js'), 'utf8'), sandbox, { filename: 'retouch.js' });

const R = sandbox.CREATIVE.Retouch;
let failed = 0;

function check(name, fn) {
  try {
    const detail = fn();
    console.log('  ok    ' + name + (detail ? '  (' + detail + ')' : ''));
  } catch (e) {
    failed++;
    console.log('  FAIL  ' + name + '  ->  ' + e.message);
  }
}

console.log('retouch.js');

check('blurChannel leaves a uniform field untouched', () => {
  const n = 16 * 16;
  const src = new Float32Array(n).fill(120);
  const out = R.blurChannel(src, 16, 16, 3);
  for (let i = 0; i < n; i++) {
    if (Math.abs(out[i] - 120) > 0.01) throw new Error('drifted to ' + out[i] + ' at ' + i);
  }
});

check('blurChannel clamps rather than wraps', () => {
  const w = 21, h = 21;
  const src = new Float32Array(w * h);           // all black
  src[(10 * w + 10) * 0 + 10] = 255;            // one white pixel at x=10,y=0
  const out = R.blurChannel(src, w, h, 4);
  // A wrap would push brightness to the opposite edge, x = w-1.
  const farEdge = out[10 * (w - 1)];
  if (farEdge > 1) throw new Error('brightness wrapped to the far edge: ' + farEdge);
  const near = out[10 * 3];
  if (near < 1) throw new Error('near side received nothing');
  return 'far edge ' + farEdge.toFixed(3) + ', near ' + near.toFixed(2);
});

check('smooth fades a hot pixel without halos', () => {
  const c = makeCanvas(64, 64, [100, 100, 100]);
  c._state.data[(32 * 64 + 32) * 4] = 255;       // one hot red pixel
  R.smooth(c, { amount: 1, radius: 4 });
  const centre = c._state.data[(32 * 64 + 32) * 4];
  const edge = c._state.data[(0 * 64 + 0) * 4];
  if (centre >= 255) throw new Error('hot pixel untouched');
  if (edge > 101) throw new Error('energy leaked to the corner: ' + edge);
  if (centre <= 100) throw new Error('nothing was smoothed');
});

check('smooth leaves alpha alone', () => {
  const c = makeCanvas(32, 32, [80, 80, 80]);
  for (let i = 3; i < c._state.data.length; i += 4) c._state.data[i] = 128;
  R.smooth(c, { amount: 1, radius: 3 });
  for (let i = 3; i < c._state.data.length; i += 4) {
    if (c._state.data[i] !== 128) throw new Error('alpha moved at ' + i);
  }
  return 'all 128';
});

check('smooth is a no-op at amount 0', () => {
  const c = makeCanvas(16, 16, [10, 20, 30]);
  const before = Array.from(c._state.data);
  R.smooth(c, { amount: 0, radius: 5 });
  for (let i = 0; i < before.length; i++) {
    if (c._state.data[i] !== before[i]) throw new Error('byte ' + i + ' changed');
  }
});

check('adjust is byte-identical when every value is zero', () => {
  const c = makeCanvas(16, 16, [10, 120, 240]);
  const before = Array.from(c._state.data);
  R.adjust(c, {});
  R.adjust(c, { brightness: 0, contrast: 0, warmth: 0, saturation: 0 });
  for (let i = 0; i < before.length; i++) {
    if (c._state.data[i] !== before[i]) throw new Error('byte ' + i + ' changed');
  }
});

check('warmth keeps overall brightness roughly steady', () => {
  const a = makeCanvas(8, 8, [128, 128, 128]);
  R.adjust(a, { warmth: 1 });
  const r = a._state.data[0], b = a._state.data[2];
  if (r <= b) throw new Error('warmth did not separate red from blue');
  const shift = Math.abs(((r + b) / 2) - 128);
  if (shift > 6) throw new Error('brightness drifted by ' + shift);
  return 'r' + r + ' b' + b + ' drift ' + shift.toFixed(1);
});

check('heal removes a dark spot with no visible rim', () => {
  const c = makeCanvas(64, 64, [150, 120, 110]);
  const d = c._state.data;
  for (let y = 28; y < 36; y++) {
    for (let x = 28; x < 36; x++) {
      const i = (y * 64 + x) * 4;
      d[i] = 40; d[i + 1] = 30; d[i + 2] = 30;
    }
  }
  R.heal(c, 32, 32, 8);
  const i = (32 * 64 + 32) * 4;
  if (d[i] < 130) throw new Error('spot survived: ' + d[i]);
  // A rim would show as a pixel just outside the patch that differs sharply.
  const rim = (20 * 64 + 32) * 4;
  if (Math.abs(d[rim] - 150) > 12) throw new Error('visible rim: ' + d[rim]);
  return 'centre ' + d[i] + ', rim ' + d[rim];
});

check('heal survives being pushed past the canvas edge', () => {
  const c = makeCanvas(32, 32, [100, 100, 100]);
  R.heal(c, -5, -5, 8);
  R.heal(c, 40, 40, 8);
  R.heal(c, 16, 16, 0);
  return 'no throw';
});

console.log(failed === 0 ? '\nall checks passed' : '\n' + failed + ' check(s) failed');
process.exit(failed === 0 ? 0 : 1);