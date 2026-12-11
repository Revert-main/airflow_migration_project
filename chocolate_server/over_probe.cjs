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
    function path(el) {
      var s = el.tagName.toLowerCase();
      if (el.id) s += "#" + el.id;
      if (el.className && typeof el.className === "string")
        s += "." + el.className.trim().split(/\s+/).slice(0, 2).join(".");
      return s;
    }
    function scrollableAncestor(el) {
      var n = el.parentElement;
      while (n && n !== document.documentElement) {
        var o = getComputedStyle(n).overflowX;
        if (o === "auto" || o === "scroll" || o === "hidden" || o === "clip") return path(n);
        n = n.parentElement;
      }
      return null;
    }
    var vw = innerWidth, over = [];
    var all = document.querySelectorAll("body *");
    for (var i = 0; i < all.length; i++) {
      var el = all[i], s = getComputedStyle(el);
      if (s.display === "none" || s.visibility === "hidden" || +s.opacity === 0) continue;
      if (s.position === "fixed") continue;
      var b = el.getBoundingClientRect();
      if (b.width === 0 || b.height === 0) continue;
      if (b.right > vw + 1 || b.left < -1) {
        over.push({ el: path(el), l: Math.round(b.left), r: Math.round(b.right),
                    w: Math.round(b.width), scrollAnc: scrollableAncestor(el) });
      }
    }
    var nav = document.querySelector("nav");
    var ns = nav ? getComputedStyle(nav) : null;
    var gb = document.querySelector("nav .nav-group-body");
    var gbs = gb ? getComputedStyle(gb) : null;
    var gbb = gb ? gb.getBoundingClientRect() : null;
    var hr = document.querySelector(".head-right");
    var hrB = hr ? hr.getBoundingClientRect() : null;
    var sb = document.querySelector("#serverBar");
    var sbB = sb ? sb.getBoundingClientRect() : null;
    return {
      docX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      overflowCount: over.length,
      overflow: over.slice(0, 25),
      navOverflow: ns ? (ns.overflowX + " / " + ns.overflowY) : null,
      groupBody: gbs ? { display: gbs.display, dir: gbs.flexDirection, w: Math.round(gbb.width), h: Math.round(gbb.height) } : null,
      headRight: hrB ? { l: Math.round(hrB.left), r: Math.round(hrB.right), w: Math.round(hrB.width) } : null,
      serverBar: sbB ? { l: Math.round(sbB.left), r: Math.round(sbB.right), w: Math.round(sbB.width) } : null
    };
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "over-probe.json"), JSON.stringify(r, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
