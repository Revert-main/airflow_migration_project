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
    function snap(label) {
      var el = document.querySelector("#chat > .toolbar");
      var s = getComputedStyle(el), b = el.getBoundingClientRect();
      var main = document.querySelector("main");
      return { label: label, tbTop: Math.round(b.top), tbBottom: Math.round(b.bottom),
               translate: s.translate, transform: s.transform,
               win: [scrollX, scrollY],
               html: [document.documentElement.scrollTop, document.documentElement.scrollHeight, document.documentElement.clientHeight],
               body: [document.body.scrollTop, document.body.scrollHeight],
               main: main ? [main.scrollTop, main.scrollHeight, main.clientHeight] : null,
               chat: (function(){var c=document.getElementById("chat"); var cb=c.getBoundingClientRect(); return [Math.round(cb.top), c.scrollTop, c.scrollHeight, c.clientHeight];})() };
    }
    var out = [snap("t1"), snap("t2"), snap("t3")];
    out.push({ label: "mainTb", box: (function(){var t=document.getElementById("mainTb"); var b=t.getBoundingClientRect(); return [Math.round(b.top), Math.round(b.bottom)];})() });
    return out;
  });
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "tb3-probe.json"), JSON.stringify(r, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
