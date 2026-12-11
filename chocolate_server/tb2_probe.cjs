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
    var matches = document.querySelectorAll("#chat > .toolbar");
    var out = { count: matches.length, items: [] };
    Array.prototype.forEach.call(matches, function (el) {
      var s = getComputedStyle(el), b = el.getBoundingClientRect();
      var chain = [], n = el;
      while (n && n !== document.body) { chain.push(n.tagName.toLowerCase() + (n.id ? "#" + n.id : "") + (n.className && typeof n.className === "string" ? "." + n.className.trim().split(/\s+/).slice(0,2).join(".") : "")); n = n.parentElement; }
      out.items.push({
        box: [Math.round(b.left), Math.round(b.top), Math.round(b.right), Math.round(b.bottom)],
        pos: s.position, transform: s.transform, margin: s.margin,
        anim: s.animationName + " / " + s.animationDuration + " / " + s.animationPlayState + " / fill:" + s.animationFillMode,
        offsetTop: el.offsetTop, offsetParent: el.offsetParent ? (el.offsetParent.tagName + "#" + el.offsetParent.id) : null,
        chain: chain.slice(0, 6)
      });
    });
    var chat = document.getElementById("chat");
    var cs = chat ? getComputedStyle(chat) : null;
    out.chat = chat ? { box: (function(){var b=chat.getBoundingClientRect(); return [Math.round(b.left),Math.round(b.top),Math.round(b.right),Math.round(b.bottom)];})(),
                        pos: cs.position, transform: cs.transform, anim: cs.animationName + " / " + cs.animationDuration + " / " + cs.animationPlayState,
                        offsetTop: chat.offsetTop, offsetParent: chat.offsetParent ? (chat.offsetParent.tagName + "#" + chat.offsetParent.id) : null } : null;
    var tb = document.getElementById("mainTb");
    if (tb) { var tbs = getComputedStyle(tb); out.mainTb = { pos: tbs.position, transform: tbs.transform, anim: tbs.animationName }; }
    return out;
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "tb2-probe.json"), JSON.stringify(r, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
