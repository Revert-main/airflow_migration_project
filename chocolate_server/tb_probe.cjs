const path = require("path");
const fs = require("fs");
let pw;
try { pw = require("playwright"); } catch (e) { pw = require("playwright-core"); }
const URL_ = "http://127.0.0.1/assistant";
async function launch() {
  const tries = [
    function () { return pw.chromium.launch({ channel: "msedge", headless: true }); },
    function () { return pw.chromium.launch({ headless: true }); }
  ];
  let err = null;
  for (const t of tries) { try { return await t(); } catch (e) { err = e; } }
  throw err;
}
(async function () {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(function () {
    function info(sel) {
      var el = document.querySelector(sel);
      if (!el) return { sel: sel, missing: true };
      var s = getComputedStyle(el), b = el.getBoundingClientRect();
      return { sel: sel, pos: s.position, z: s.zIndex, box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] };
    }
    var hr = document.querySelector(".head-right");
    var hrKids = [];
    if (hr) Array.prototype.forEach.call(hr.children, function (c) {
      var b = c.getBoundingClientRect();
      hrKids.push({ id: c.id || c.className, box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] });
    });
    return {
      header: info("header"), headTop: info(".head-top"), mainTb: info("#mainTb"),
      main: info("main"), nav: info("nav"), chat: info("#chat"),
      toolbar: info("#chat > .toolbar"), cmd: info("#cmd"),
      headRight: hr ? { box: (function(){var b=hr.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)];})(),
                        wrap: getComputedStyle(hr).flexWrap, kids: hrKids } : null
    };
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "tb-probe.json"), JSON.stringify(r, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
