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
  var errs = [];
  p.on("pageerror", function (e) { errs.push(e.message); });
  await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
  var samples = [];
  for (var t = 0; t < 36; t++) {
    await p.waitForTimeout(2000);
    var r = await p.evaluate(function () {
      var nav = document.querySelector("nav");
      if (!nav) return { t: 0, missing: true };
      var nb = nav.getBoundingClientRect();
      var kids = [];
      Array.prototype.forEach.call(nav.children, function (c, i) {
        var cb = c.getBoundingClientRect();
        if (cb.height > 300 || cb.width > 2000) {
          kids.push({ i: i, tag: c.tagName, cls: (typeof c.className === "string" ? c.className : ""),
                      id: c.id, h: Math.round(cb.height), w: Math.round(cb.width),
                      txt: (c.textContent || "").slice(0, 60) });
        }
      });
      return { t: 0, navH: Math.round(nb.height), navTop: Math.round(nb.top),
               mainH: Math.round((document.querySelector("main") || { getBoundingClientRect: function(){return {height:0};} }).getBoundingClientRect().height),
               bigKids: kids,
               childCount: nav.children.length,
               chatH: Math.round((document.getElementById("chat") || { getBoundingClientRect: function(){return {height:0};} }).getBoundingClientRect().height) };
    });
    r.t = (t + 1) * 2;
    samples.push(r);
    if (r.navH && r.navH > 5000) break;
  }
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "navtime-probe.json"),
    JSON.stringify({ samples: samples, errs: errs }, null, 2));
  console.log("ok last=" + JSON.stringify(samples[samples.length - 1]).slice(0, 400));
  await b.close();
  process.exit(0);
})();
