/* lineglyph -- computes the portal's wave line-art background in the browser.
   Same design as the Mint lineglyph.py (smooth wave field, infinity ribbon,
   cross currents, quiet drafting frame), seeded by the page path so every
   page carries its own drawing. Idempotent: dressed pages are skipped. */
(function () {
  'use strict';
  try {
    if (document.querySelector('.lineart-bg')) return;
    var W = 1600, H = 900;
    function seedFor(s) { var h = 0; for (var i = 0; i < s.length; i++) h += (i + 1) * s.charCodeAt(i); return (h % 997) + 1; }
    function ph(seed, n) { return ((seed * 2654435761 + n * 40503) % 6283) / 1000; }
    function pts(a) { return a.map(function (p) { return Math.round(p[0]) + ',' + Math.round(p[1]); }).join(' '); }

    function waves(count, seed) {
      var out = '', yLo = 96, yHi = H - 116;
      for (var i = 0; i < count; i++) {
        var t = i / (count - 1);
        var base = yLo + (yHi - yLo) * t;
        var env = 1 - Math.pow(Math.abs(2 * t - 1), 2);
        var a1 = 24 + 66 * env, a2 = 9 + 24 * env;
        var l1 = W * (0.60 + 0.32 * Math.sin(seed + i * 1.7));
        var l2 = W * (0.22 + 0.09 * Math.cos(seed * 0.7 + i));
        var p1 = ph(seed, 10 + i) * 6.2832, p2 = ph(seed, 40 + i) * 6.2832;
        var seq = [];
        for (var x = -40; x <= W + 40; x += 13) {
          seq.push([x, base + a1 * Math.sin(2 * Math.PI * x / l1 + p1) + a2 * Math.sin(2 * Math.PI * x / l2 + p2)]);
        }
        out += '<path d="M' + pts(seq) + '"/>';
      }
      return out;
    }

    function cross(count, seed) {
      var out = '', xLo = 120, xHi = W - 120;
      for (var i = 0; i < count; i++) {
        var t = i / (count - 1);
        var base = xLo + (xHi - xLo) * t;
        var env = 1 - Math.pow(Math.abs(2 * t - 1), 2);
        var amp = 30 + 90 * env;
        var lam = H * (0.75 + 0.3 * Math.sin(seed * 1.3 + i * 2.1));
        var phi = ph(seed, 70 + i) * 6.2832;
        var seq = [];
        for (var y = -40; y <= H + 40; y += 16) {
          seq.push([base + amp * Math.sin(2 * Math.PI * y / lam + phi) + 10 * Math.sin(2 * Math.PI * y / (lam * 0.37) + phi * 2), y]);
        }
        out += '<path d="M' + pts(seq) + '"/>';
      }
      return out;
    }

    function ribbon(cx, cy, s, seed) {
      var seq = [], n = 150;
      for (var k = 0; k <= n; k++) {
        var t = 2 * Math.PI * k / n;
        var den = 1 + Math.pow(Math.sin(t), 2);
        seq.push([cx + s * Math.cos(t) / den, cy + s * Math.sin(t) * Math.cos(t) / den]);
      }
      var tilt = 0.14 * Math.sin(seed);
      var seq2 = seq.map(function (p) {
        return [cx + (p[0] - cx) * 0.80 + (p[1] - cy) * tilt, cy + (p[1] - cy) * 0.80 + 12];
      });
      return '<path d="M' + pts(seq) + '"/><path d="M' + pts(seq2) + '"/>';
    }

    function frame() {
      var x0 = 14, y0 = 14, x1 = W - 14, y1 = H - 14, L = 34, out = '';
      out += '<rect x="' + x0 + '" y="' + y0 + '" width="' + (x1 - x0) + '" height="' + (y1 - y0) + '" fill="none"/>';
      var cs = [[x0, y0, 1, 1], [x1, y0, -1, 1], [x0, y1, 1, -1], [x1, y1, -1, -1]];
      for (var i = 0; i < 4; i++) out += '<path d="M' + cs[i][0] + ',' + cs[i][1] + ' h' + (cs[i][2] * L) + ' M' + cs[i][0] + ',' + cs[i][1] + ' v' + (cs[i][3] * L) + '"/>';
      var ds = [[(x0 + x1) / 2, y0, 1], [(x0 + x1) / 2, y1, -1], [x0, (y0 + y1) / 2, 1], [x1, (y0 + y1) / 2, -1]];
      for (var j = 0; j < 4; j++) out += '<path d="M' + ds[j][0] + ',' + (ds[j][1] - 7 * ds[j][2]) + ' l7,' + (7 * ds[j][2]) + ' L0,' + (14 * ds[j][2]) + ' l-7,' + (7 * ds[j][2]) + ' Z"/>';
      return out;
    }

    var seed = seedFor(location.pathname || '/');
    var groups = '<g class="la-waves" fill="none">' + waves(26, seed) + '</g>'
      + '<g class="la-cross" fill="none">' + cross(7, seed) + '</g>'
      + '<g class="la-ribbon" fill="none">'
      + ribbon(W * (0.30 + 0.05 * Math.sin(seed * 0.9)), H * (0.44 + 0.04 * Math.cos(seed * 0.6)), 300, seed)
      + '</g>'
      + '<g class="la-frame" fill="none">' + frame() + '</g>';
    var svg = '<svg viewBox="0 0 ' + W + ' ' + H + '" preserveAspectRatio="xMidYMid slice" aria-hidden="true">'
      + '<defs><linearGradient id="laGrad" gradientUnits="userSpaceOnUse" x1="0" y1="0" x2="' + W + '" y2="0">'
      + '<stop offset="0" stop-color="#3ef2e2"/><stop offset=".42" stop-color="#35a8ff"/>'
      + '<stop offset=".70" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff2d95"/>'
      + '</linearGradient></defs>' + groups + '</svg>';

    var MARK = '<svg viewBox="0 0 64 44" aria-hidden="true"><defs><linearGradient id="infMarkGrad" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#3ef2e2"/><stop offset=".45" stop-color="#35a8ff"/><stop offset=".75" stop-color="#a78bfa"/><stop offset="1" stop-color="#ff2d95"/></linearGradient></defs><path d="M32 22 C 23 9, 6 9, 6 22 C 6 35, 23 35, 32 22 C 41 9, 58 9, 58 22 C 58 35, 41 35, 32 22" fill="none" stroke="url(#infMarkGrad)" stroke-width="3.2" stroke-linecap="round"/></svg>';
    function brand() {
      if (document.querySelector('.inf-logo')) return;
      var h = document.querySelector('h1') || document.querySelector('h2');
      if (!h) return;
      var span = document.createElement('span');
      span.className = 'inf-logo';
      span.style.cssText = 'display:inline-flex;vertical-align:-.12em;margin-right:.35em';
      span.innerHTML = MARK;
      h.insertBefore(span, h.firstChild);
    }
    function inject() {
      if (document.querySelector('.lineart-bg')) return;
      var div = document.createElement('div');
      div.className = 'lineart-bg';
      div.setAttribute('aria-hidden', 'true');
      div.innerHTML = svg;
      document.body.insertBefore(div, document.body.firstChild);
    }
    /* 2026-12-16: the background drawing (wave field, cross currents,
       infinity ribbon, drafting frame) is off by owner request -- only the
       heading ∞ mark (a logo, not the background) is still placed. inject()
       stays defined so a cached copy of this file that still calls it is
       caught by the .lineart-bg guard in lineart.css. */
    if (document.body) { brand(); }
    else document.addEventListener('DOMContentLoaded', brand);
  } catch (e) { /* art must never break a page */ }
})();
