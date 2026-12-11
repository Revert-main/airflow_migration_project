/* One-off: find WHAT overflows and WHAT is clipped at a given viewport. */
const path = require("path");
const fs = require("fs");
let pw;
try { pw = require("playwright"); } catch (e) { pw = require("playwright-core"); }
const URL_ = process.env.INSPECT_URL || "http://127.0.0.1/assistant";
const OUT = path.join(__dirname, "..", "scratch", "diag-report.json");

async function launch() {
  const tries = [
    function () { return pw.chromium.launch({ channel: "msedge", headless: true }); },
    function () { return pw.chromium.launch({ channel: "chrome", headless: true }); },
    function () { return pw.chromium.launch({ headless: true }); }
  ];
  let err = null;
  for (const t of tries) { try { return await t(); } catch (e) { err = e; } }
  throw err;
}

(async function () {
  const browser = await launch();
  const res = { started: new Date().toISOString(), viewports: [] };
  for (const vp of [[390, 844], [1024, 768], [820, 1100]]) {
    const page = await browser.newPage({ viewport: { width: vp[0], height: vp[1] } });
    await page.goto(URL_, { waitUntil: "load", timeout: 40000 });
    await page.waitForTimeout(2200);
    await page.evaluate(function () {
      Array.prototype.forEach.call(document.querySelectorAll("#welcome"), function (e) { e.classList.remove("on"); });
    });
    await page.waitForTimeout(300);
    const m = await page.evaluate(function (vp) {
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
      var vw = vp[0], vh = vp[1];
      /* every element whose right edge passes the window: the h-overflow source */
      var wide = [];
      Array.prototype.forEach.call(document.querySelectorAll("*"), function (el) {
        if (!vis(el)) return;
        var b = R(el);
        if (b.right > vw + 1 || b.left < -1) {
          wide.push({ sel: el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") +
                     (el.className && typeof el.className === "string" ? "." + el.className.split(/\s+/).slice(0, 3).join(".") : ""),
                     box: b, txt: (el.textContent || "").trim().slice(0, 30) });
        }
      });
      wide.sort(function (a, b) { return (b.box.right - vw) - (a.box.right - vw); });
      var pt = document.getElementById("promptText");
      var prompt = pt ? { box: R(pt), sw: pt.scrollWidth, cw: pt.clientWidth, sh: pt.scrollHeight, ch: pt.clientHeight,
                          ovx: getComputedStyle(pt).overflowX, ovy: getComputedStyle(pt).overflowY,
                          ws: getComputedStyle(pt).whiteSpace, fs: getComputedStyle(pt).fontSize,
                          txt: (pt.textContent || "").slice(0, 60) } : null;
      var bands = {};
      ["header", "#mainTb", "nav", "main", "#chat", "#cmd", "#prompt", "#taskbar"].forEach(function (s) {
        var el = document.querySelector(s);
        if (el && vis(el)) bands[s] = R(el);
      });
      return { docOverflowX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
               docOverflowY: document.documentElement.scrollHeight - document.documentElement.clientHeight,
               wide: wide.slice(0, 25), prompt: prompt, bands: bands };
    }, vp);
    res.viewports.push({ vp: vp[0] + "x" + vp[1], m: m });
    await page.close();
  }
  fs.writeFileSync(OUT, JSON.stringify(res, null, 2));
  console.log("written " + OUT);
  await browser.close();
  process.exit(0);
})();
