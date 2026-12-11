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
  const p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  var net = [];
  p.on("response", function (r) {
    if (r.url().indexOf("toolregistry") >= 0) net.push(r.status() + " " + r.url());
  });
  var errs = [];
  p.on("pageerror", function (e) { errs.push(e.message); });
  await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
  await p.waitForTimeout(6000);
  var r = await p.evaluate(async function () {
    var el = document.querySelector("[data-sara-tool-status]");
    var out = { flag: !!window.__saraToolStatus, exists: !!el };
    if (el) { var b = el.getBoundingClientRect();
      out.box = { l: Math.round(b.left), t: Math.round(b.top), r: Math.round(b.right), b: Math.round(b.bottom) };
      out.head = (el.querySelector("[data-ts-head]") || {}).textContent || null; }
    try {
      var resp = await fetch("/api/sara/toolregistry", { credentials: "same-origin" });
      var txt = await resp.text();
      out.api = resp.status + " " + txt.slice(0, 160);
    } catch (e) { out.api = "ERR " + e.message; }
    return out;
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "sts-probe.json"),
    JSON.stringify({ r: r, net: net, errs: errs }, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
