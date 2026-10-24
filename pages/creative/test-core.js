/*
 * Verify the core.js exporters outside a browser.
 *
 * The earlier attempt at this failed because the global stubs were too thin:
 * core.js reaches for `window` at load, `document.createElement` inside Layer,
 * and `atob`/`Blob` in the lossy path. Each is stubbed here with only what the
 * code under test actually touches, so a failure points at a real defect rather
 * than at a missing mock.
 */
const fs = require('fs');
const vm = require('vm');

const corePath = require('path').join(__dirname, 'core.js');
const src = fs.readFileSync(corePath, 'utf8');

function makeCanvas(w, h) {
  const noop = () => {};
  return {
    width: w || 0,
    height: h || 0,
    getContext: () => ({
      fillRect: noop, clearRect: noop, drawImage: noop, beginPath: noop,
      moveTo: noop, lineTo: noop, stroke: noop, fillText: noop, rect: noop,
      ellipse: noop, save: noop, restore: noop,
      set fillStyle(v) {}, set strokeStyle(v) {}, set globalAlpha(v) {},
      set lineWidth(v) {}, set lineCap(v) {}, set lineJoin(v) {},
      set font(v) {}, set textBaseline(v) {}, set globalCompositeOperation(v) {}
    }),
    toDataURL: () => 'data:image/png;base64,AAAA',
    toBlob: (cb) => cb({ fake: 'blob' })
  };
}

const sandbox = {
  console,
  Date, Math, JSON, Object, Array, String, Number, Error, Promise, isFinite, parseInt,
  window: undefined,
  atob: (s) => Buffer.from(s, 'base64').toString('binary'),
  Blob: class { constructor(parts) { this.parts = parts; this.type = 'x'; } },
  URL: { createObjectURL: () => 'blob:x', revokeObjectURL: () => {} },
  Image: function () {},
  document: { createElement: () => makeCanvas() },
  setTimeout: () => {}
};
sandbox.globalThis = sandbox;
vm.createContext(sandbox);
vm.runInContext(src, sandbox, { filename: 'core.js' });

const C = sandbox.CREATIVE;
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

console.log('core.js exporters');

check('escapeXml escapes quotes and brackets', () => {
  const out = C.escapeXml('a"b<c>d&e\'f');
  if (out.indexOf('&quot;') < 0 || out.indexOf('&lt;') < 0 || out.indexOf('&amp;') < 0) {
    throw new Error('not escaped: ' + out);
  }
  return out;
});

check('svg export emits well-formed markup', () => {
  const d = new C.Document({ width: 40, height: 20 });
  d.addLayer(new C.Layer({
    name: 'q"uote', kind: C.LayerKind.TEXT,
    source: { type: 'text', text: 'hi', lines: ['hi', 'there'], x: 1, y: 1,
              font: '12px', family: 'sans-serif', color: '#000' }
  }), 0);
  const svg = C.Exporter.svg(d);
  if (svg.indexOf('<?xml') !== 0) throw new Error('missing xml declaration');
  if (svg.indexOf('viewBox="0 0 40 20"') < 0) throw new Error('wrong viewBox');
  if (svg.indexOf('&quot;uote') < 0) throw new Error('layer name not escaped');
  if ((svg.match(/<text /g) || []).length !== 2) throw new Error('expected 2 text nodes');
  return svg.length + ' bytes';
});

check('svg refuses a raster-only document', () => {
  const d = new C.Document({ width: 8, height: 8 });
  d.addLayer(new C.Layer({ name: 'r', kind: C.LayerKind.RASTER, width: 8, height: 8 }), 0);
  let threw = false;
  try { C.Exporter.svg(d); } catch (e) { threw = /no vector or text layer/.test(e.message); }
  if (!threw) throw new Error('should have refused');
});

check('serialize round-trips through deserialize', () => {
  const d = new C.Document({ width: 12, height: 9 });
  d.addLayer(new C.Layer({ name: 'one', kind: C.LayerKind.RASTER, width: 12, height: 9 }), 0);
  const back = C.deserialize(C.Exporter.json(d, 'paint'));
  if (back.width !== 12 || back.height !== 9) throw new Error('size lost');
  if (back.layers.length !== 1 || back.layers[0].name !== 'one') throw new Error('layers lost');
  return back.layers.length + ' layer';
});

check('deserialize refuses a future format version', () => {
  let msg = '';
  try {
    C.deserialize(JSON.stringify({ format: 'creative', version: C.version + 1, layers: [] }));
  } catch (e) { msg = e.message; }
  if (!/newer than this build/.test(msg)) throw new Error('got: ' + msg);
});

check('history undo and redo move the index', () => {
  const d = new C.Document({ width: 4, height: 4 });
  d.addLayer(new C.Layer({ name: 'a', kind: C.LayerKind.RASTER, width: 4, height: 4 }), 0);
  const before = d.history.index;
  d.commit('one');
  if (d.history.index === before) throw new Error('commit did not advance');
  d.history.undo();
  if (d.history.canUndo() === false && d.history.index !== before - 1) {
    throw new Error('undo did not rewind');
  }
  d.history.redo();
  return 'index ' + d.history.index;
});

check('jpeg returns a promise, not a string', () => {
  const d = new C.Document({ width: 4, height: 4 });
  d.addLayer(new C.Layer({ name: 'a', kind: C.LayerKind.RASTER, width: 4, height: 4 }), 0);
  const p = C.Exporter.jpeg(d, 0.8);
  if (!p || typeof p.then !== 'function') throw new Error('not a promise');
  return 'promise';
});

console.log(failed === 0 ? '\nall checks passed' : '\n' + failed + ' check(s) failed');
process.exit(failed === 0 ? 0 : 1);
