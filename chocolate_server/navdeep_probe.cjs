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
function snap() {
  var nav = document.querySelector("nav");
  var body = nav ? nav.children[14] : null;
  if (!body) return { missing: true };
  var out = { bodyH: Math.round(body.getBoundingClientRect().height), big: [], depth: [] };
  var all = body.querySelectorAll("*");
  for (var i = 0; i < all.length; i++) {
    var el = all[i], b = el.getBoundingClientRect();
    if (b.height > 400) {
      out.big.push({ tag: el.tagName, cls: (typeof el.className === "string" ? el.className : "").slice(0,60),
        id: el.id, h: Math.round(b.height), w: Math.round(b.width),
        kids: el.children.length, txt: (el.textContent || "").slice(0, 80) });
    }
  }
  out.total = all.length;
  return out;
}
(async function () {
  const b = await launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 } });
  await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
  await p.waitForTimeout(3000);
  var s1 = await p.evaluate(snap);
  await p.waitForTimeout(4000);
  var s2 = await p.evaluate(snap);
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "navdeep-probe.json"),
    JSON.stringify({ s1: s1, s2: s2 }, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
