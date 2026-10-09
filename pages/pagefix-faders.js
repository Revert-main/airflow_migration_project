/* pagefix: faders */
(function () {
  'use strict';
  var FW = 30, FH = 132;          /* canvas pixels; CSS matches via !important */

  function css(name, fallback) {
    try {
      var v = getComputedStyle(document.documentElement).getPropertyValue(name);
      return (v || '').trim() || fallback;
    } catch (e) { return fallback; }
  }

  function roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    if (ctx.roundRect) { ctx.roundRect(x, y, w, h, r); return; }
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  /* Draws a console fader in place of the page's dial. */
  function faderDraw(cv, def, value) {
    var ctx = cv.getContext('2d');
    var W = cv.width, H = cv.height;
    if (cv.width !== FW) { cv.width = FW; }
    if (cv.height !== FH) { cv.height = FH; }
    W = cv.width; H = cv.height;

    var n = knobNorm(def, value);
    var bipolar = def.min < 0 && def.max > 0;
    var mid = bipolar ? 0.5 : 0;          /* where an unipolar fader starts */
    var pad = 5;
    var trackW = 8;
    var tx = Math.round((W - trackW) / 2);
    var top = pad, bot = H - pad;
    var travel = bot - top;
    var y = bot - n * travel;

    var groove = css('--panel', '#14142a');
    var line = css('--border', '#2a2a44');
    var mint = css('--mint', '#39f0c8');
    var pink = css('--pink', '#ff3d8a');
    var dim = css('--dim', '#8a8aa8');

    ctx.clearRect(0, 0, W, H);

    /* groove */
    ctx.fillStyle = groove;
    roundRect(ctx, tx - 1, top - 1, trackW + 2, travel + 2, (trackW + 2) / 2);
    ctx.fill();
    ctx.strokeStyle = line;
    ctx.lineWidth = 1;
    roundRect(ctx, tx - 1, top - 1, trackW + 2, travel + 2, (trackW + 2) / 2);
    ctx.stroke();

    /* fill: from the bottom for unipolar, from the centre for bipolar */
    var fy = Math.max(top, Math.min(bot, y));
    if (Math.abs(fy - (bot - mid * travel)) > 1) {
      var grad = ctx.createLinearGradient(0, bot, 0, top);
      grad.addColorStop(0, mint);
      grad.addColorStop(1, bipolar ? pink : mint);
      ctx.fillStyle = grad;
      if (bipolar) {
        var cy = bot - mid * travel;
        roundRect(ctx, tx, Math.min(fy, cy), trackW, Math.abs(fy - cy), 4);
      } else {
        roundRect(ctx, tx, fy, trackW, bot - fy, 4);
      }
      ctx.fill();
    }

    /* centre detent, only where one means something */
    if (bipolar) {
      var cy2 = bot - mid * travel;
      ctx.strokeStyle = dim;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(tx - 4, Math.round(cy2) + 0.5);
      ctx.lineTo(tx + trackW + 4, Math.round(cy2) + 0.5);
      ctx.stroke();
    }

    /* scale ticks at 0 / 50 / 100 of travel */
    ctx.fillStyle = dim;
    for (var k = 0; k <= 4; k++) {
      var ty = bot - (travel * k / 4);
      var long = (k === 0 || k === 2 || k === 4);
      ctx.fillRect(W - 5, Math.round(ty) - (long ? 1 : 0), long ? 3 : 2, long ? 2 : 1);
    }

    /* the cap */
    var cy3 = Math.max(top, Math.min(bot, y));
    ctx.fillStyle = '#fff';
    roundRect(ctx, tx - 5, cy3 - 4, trackW + 10, 8, 3);
    ctx.fill();
    ctx.strokeStyle = bipolar ? (n >= mid ? mint : pink) : mint;
    ctx.lineWidth = 1.5;
    roundRect(ctx, tx - 5, cy3 - 4, trackW + 10, 8, 3);
    ctx.stroke();
    /* a line across the cap, the way a fader handle reads at a glance */
    ctx.strokeStyle = 'rgba(0,0,0,.55)';
    ctx.beginPath();
    ctx.moveTo(tx - 1, cy3);
    ctx.lineTo(tx + trackW + 1, cy3);
    ctx.stroke();

    cv.setAttribute('aria-valuenow', String(value));
  }

  function sizeAll() {
    var cvs = document.querySelectorAll('canvas.knob');
    for (var i = 0; i < cvs.length; i++) {
      var cv = cvs[i];
      if (cv.width !== FW) cv.width = FW;
      if (cv.height !== FH) cv.height = FH;
    }
  }

  function redraw() {
    if (typeof syncKnobs === 'function') { try { syncKnobs(); return; } catch (e) {} }
    if (typeof KNOBS !== 'object' || !KNOBS) return;
    for (var k in KNOBS) {
      var inst = KNOBS[k];
      if (!inst || !inst.cv || !inst.def) continue;
      try { faderDraw(inst.cv, inst.def, inst.def.get()); } catch (e) {}
    }
  }

  function install() {
    if (typeof window.knobDraw !== 'function' || typeof window.knobNorm !== 'function') {
      return false;                        /* the page has not booted yet */
    }
    if (!window.__faderInstalled) {
      window.knobDraw = faderDraw;
      window.__faderInstalled = true;
    }
    sizeAll();
    redraw();
    return true;
  }

  function boot() {
    if (install()) return;
    /* The lab can be opened later and knobAttach() runs on boot, so keep
       trying for a while rather than missing the knobs entirely. */
    var tries = 0;
    var iv = setInterval(function () {
      if (install() || ++tries > 60) clearInterval(iv);
    }, 100);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot);
  } else {
    boot();
  }
  /* the panel can be re-rendered, which re-creates the canvases */
  document.addEventListener('click', function (e) {
    var t = e.target;
    if (t && (t.id === 'slPanel' || t.id === 'slOpen'
              || (t.closest && t.closest('#slPanel')))) {
      setTimeout(function () { sizeAll(); redraw(); }, 120);
    }
  }, true);
})();
