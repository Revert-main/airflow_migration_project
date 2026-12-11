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
      return { sel: sel, display: s.display, dir: s.flexDirection, pos: s.position,
               box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)],
               w: Math.round(b.width), h: Math.round(b.height),
               pad: s.padding, width: s.width, flex: s.flex };
    }
    var nav = document.querySelector("nav");
    var kids = [];
    if (nav) {
      Array.prototype.forEach.call(nav.children, function (c, i) {
        if (i > 4) return;
        var b = c.getBoundingClientRect();
        kids.push({ tag: c.tagName, cls: c.className, box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)] });
      });
    }
    var sub = document.querySelector("header .brand > .sub");
    return {
      mq700: matchMedia("(max-width:700px)").matches,
      header: info("header"), main: info("main"), nav: info("nav"),
      chat: info("#chat"), cmd: info("#cmd"), prompt: info("#prompt"),
      taskbar: info("#taskbar"),
      sub: sub ? getComputedStyle(sub).display : "no-sub",
      navKids: kids, navChildCount: nav ? nav.children.length : 0,
      docX: document.documentElement.scrollWidth - document.documentElement.clientWidth,
      docY: document.documentElement.scrollHeight - document.documentElement.clientHeight
    };
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "nav-probe.json"), JSON.stringify(r, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
