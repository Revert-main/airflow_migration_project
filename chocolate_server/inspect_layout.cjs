/* Layout inspect for /assistant -- proportional bands, no overlap, no overflow.
 * Run on the Windows host: node chocolate_server/inspect_layout.cjs
 * Exit 0 = every viewport passed. Screenshots + inspect-report.json in scratch/.
 */
const path = require("path");
const fs = require("fs");

let pw;
try { pw = require("playwright"); } catch (e) { pw = require("playwright-core"); }

const URL_ = process.env.INSPECT_URL || "http://127.0.0.1/assistant";
const SHOT_DIR = process.env.INSPECT_SHOTS || path.join(__dirname, "..", "scratch");
const REPORT = path.join(SHOT_DIR, "inspect-report.json");
const VPS = [[1920,1080],[1600,900],[1366,768],[1280,800],[1024,768],[820,1100],[390,844]];

const BANDS = [
  "header", "#mainTb", "nav", "main", "section.on", "#chat",
  "#chat > .toolbar", "#chat > .composer-setup", "#chat > .composer",
  "#chat > .scroll", "#cmd", "#prompt", "#taskbar"
];

const CLIPPED = [
  "#cmdTabs", "#cmdTabs button", "#tbItems", ".chatstat", ".comp",
  "header .sub", "#promptText", ".roll > summary", "nav button",
  "#msgs .msg", "#serverBar"
];

function save(state) {
  try { fs.writeFileSync(REPORT, JSON.stringify(state, null, 2)); } catch (e) {}
}

async function launch() {
  /* This box has a bogus PAC at AutoConfigURL=9.9.9.9 (HKCU Internet
   * Settings), so Chromium hangs on navigation unless the proxy is bypassed.
   * Measured 2026-12-12: goto timed out at 60s without these flags. */
  const NOPROXY = ["--no-proxy-server", "--proxy-bypass-list=*"];
  const tries = [
    function () { return pw.chromium.launch({ channel: "msedge", headless: true, args: NOPROXY }); },
    function () { return pw.chromium.launch({ channel: "chrome", headless: true, args: NOPROXY }); },
    function () { return pw.chromium.launch({ headless: true, args: NOPROXY }); }
  ];
  let err = null;
  for (const t of tries) { try { return await t(); } catch (e) { err = e; } }
  throw err;
}

async function measure(page) {
  return page.evaluate(function (arg) {
    var BANDS = arg.BANDS, CLIPPED = arg.CLIPPED;
    function R(el) {
      var r = el.getBoundingClientRect();
      return { left: Math.round(r.left), top: Math.round(r.top), right: Math.round(r.right),
               bottom: Math.round(r.bottom), w: Math.round(r.width), h: Math.round(r.height) };
    }
    function vis(el) {
      var s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) return false;
      var r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }
    var bands = [];
    for (var i = 0; i < BANDS.length; i++) {
      var el = document.querySelector(BANDS[i]);
      if (!el || !vis(el)) continue;
      var b = R(el); b.sel = BANDS[i]; bands.push(b);
    }
    var overlap = [];
    for (var x = 0; x < bands.length; x++) {
      for (var y = x + 1; y < bands.length; y++) {
        var a = bands[x], c = bands[y];
        var nested = (a.left <= c.left && a.top <= c.top && a.right >= c.right && a.bottom >= c.bottom) ||
                     (c.left <= a.left && c.top <= a.top && c.right >= a.right && c.bottom >= a.bottom);
        if (nested) continue;
        var w = Math.min(a.right, c.right) - Math.max(a.left, c.left);
        var h = Math.min(a.bottom, c.bottom) - Math.max(a.top, c.top);
        if (w > 2 && h > 2) overlap.push({ a: a.sel, b: c.sel, w: w, h: h, px: w * h });
      }
    }
    var outside = [];
    var vw = innerWidth, vh = innerHeight;
    for (var k = 0; k < bands.length; k++) {
      var bb = bands[k];
      if (bb.right > vw + 2 || bb.left < -2 || bb.bottom > vh + 2 || bb.top < -2) {
        outside.push({ sel: bb.sel, box: bb, vw: vw, vh: vh });
      }
    }
    var clipped = [];
    for (var q = 0; q < CLIPPED.length; q++) {
      var sel = CLIPPED[q];
      Array.prototype.forEach.call(document.querySelectorAll(sel), function (node, idx) {
        if (!vis(node)) return;
        var s = getComputedStyle(node);
        /* text-overflow: ellipsis is designed truncation, not a clipped box. */
        var cutX = (s.overflowX === "hidden" || s.overflowX === "clip") &&
                   s.textOverflow !== "ellipsis" &&
                   node.scrollWidth > node.clientWidth + 2;
        var cutY = (s.overflowY === "hidden" || s.overflowY === "clip") && node.scrollHeight > node.clientHeight + 2;
        if (cutX || cutY) {
          clipped.push({ sel: sel + "[" + idx + "]", sw: node.scrollWidth, cw: node.clientWidth,
                         sh: node.scrollHeight, ch: node.clientHeight,
                         text: (node.textContent || "").trim().slice(0, 48) });
        }
      });
    }
    var doc = document.documentElement;
    return { vw: vw, vh: vh, docOverflowX: doc.scrollWidth - doc.clientWidth,
             docOverflowY: doc.scrollHeight - doc.clientHeight,
             bands: bands, overlap: overlap, outside: outside, clipped: clipped };
  }, { BANDS: BANDS, CLIPPED: CLIPPED });
}

async function inspectTabs(page) {
  var out = [];
  var labels = ["Inspect", "Utils"];
  for (var i = 0; i < labels.length; i++) {
    var label = labels[i];
    var tab = page.locator("#cmdTabs button", { hasText: label }).first();
    if (!(await tab.count())) { out.push({ label: label, found: false }); continue; }
    await tab.click();
    await page.waitForTimeout(600);
    var status = await page.evaluate(function () {
      function g(id) {
        var el = document.getElementById(id);
        return el ? (el.textContent || "").trim().slice(0, 300) : null;
      }
      return { cmdStatus: g("cmdStatus"), cmdAbout: g("cmdAbout") };
    });
    out.push({ label: label, found: true, status: status });
  }
  await page.evaluate(function () {
    var b = document.querySelector("#cmdTabs button");
    if (b) b.click();
  });
  return out;
}

function withTimeout(promise, ms, what) {
  return Promise.race([
    promise,
    new Promise(function (res, rej) { setTimeout(function () { rej(new Error("timeout " + what)); }, ms); })
  ]);
}

(async function () {
  if (!fs.existsSync(SHOT_DIR)) fs.mkdirSync(SHOT_DIR, { recursive: true });
  var state = { url: URL_, started: new Date().toISOString(), pass: 0, fail: 0,
                done: [], failures: [] };
  save(state);
  var browser = await launch();

  for (var v = 0; v < VPS.length; v++) {
    var w = VPS[v][0], h = VPS[v][1];
    var label = w + "x" + h;
    var page = await browser.newPage({ viewport: { width: w, height: h } });
    var errs = [];
    page.on("pageerror", function (e) { errs.push(e.message); });
    try {
      /* waitUntil "load" never fires on this page: it has 404 subresources
       * (assistant-skin.css, fonts) that keep readyState at "interactive"
       * (measured 2026-12-12). domcontentloaded + settle is the honest point. */
      await page.goto(URL_, { waitUntil: "domcontentloaded", timeout: 40000 });
      await page.waitForTimeout(3000);
      await page.evaluate(function () {
        Array.prototype.forEach.call(document.querySelectorAll("#welcome"), function (e) {
          e.classList.remove("on");
        });
      });
      await page.waitForTimeout(300);
      var m = await measure(page);
      var tabs = await inspectTabs(page);
      /* Each kv block renders on exactly one tab: cmdStatus with Inspect,
         cmdAbout with Utils. Checking both after each click flagged every
         viewport as status-empty. */
      var NEED = { Inspect: "cmdStatus", Utils: "cmdAbout" };
      var statusBad = tabs.filter(function (t) {
        if (!t.found) return false;
        var v = t.status[NEED[t.label]];
        return !v || v === "...";
      });
      var bad = [];
      if (m.docOverflowX > 2) bad.push("h-overflow " + m.docOverflowX + "px");
      if (m.overlap.length) bad.push("overlap " + m.overlap.map(function (o) { return o.a + "x" + o.b; }).join(","));
      if (m.outside.length) bad.push("outside " + m.outside.map(function (o) { return o.sel; }).join(","));
      if (m.clipped.length) bad.push("clipped " + m.clipped.map(function (c) { return c.sel; }).join(","));
      if (statusBad.length) bad.push("status-empty " + statusBad.map(function (t) { return t.label; }).join(","));
      if (errs.length) bad.push("js-error " + errs[0]);
      await page.screenshot({ path: path.join(SHOT_DIR, "inspect-" + label + ".png") });
      var row = { vp: label, bad: bad, m: m, tabs: tabs, errs: errs };
      if (bad.length) { state.fail++; state.failures.push(row); }
      else { state.pass++; state.done.push(label); }
      console.log(label + "  " + (bad.length ? "FAIL  " + bad.join(" | ") : "PASS  bands=" + m.bands.length));
      if (bad.length) {
        console.log("   overlap: " + JSON.stringify(m.overlap));
        console.log("   outside: " + JSON.stringify(m.outside.map(function (o) { return o.sel; })));
        console.log("   clipped: " + JSON.stringify(m.clipped));
        console.log("   tabs:    " + JSON.stringify(tabs));
      }
    } catch (e) {
      state.fail++;
      state.failures.push({ vp: label, bad: ["throw " + e.message] });
      console.log(label + "  FAIL  throw " + e.message);
    }
    state.finished = new Date().toISOString();
    save(state);
    try { await page.close(); } catch (e) {}
  }

  save(state);
  console.log("");
  console.log(state.pass + "/" + (state.pass + state.fail) + " viewports passed  report: " + REPORT);
  try { await withTimeout(browser.close(), 4000, "browser.close"); } catch (e) {}
  process.exit(state.fail ? 1 : 0);
})();
