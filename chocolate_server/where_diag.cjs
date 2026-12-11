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
  const out = [];
  for (const vp of [[390,844],[820,1100],[1024,768],[1920,1080]]) {
    const p = await b.newPage({ viewport: { width: vp[0], height: vp[1] } });
    await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
    await p.waitForTimeout(2000);
    const r = await p.evaluate(function (vp) {
      function box(el){ if(!el) return null; var b=el.getBoundingClientRect();
        return {l:Math.round(b.left),r:Math.round(b.right),w:Math.round(b.width)}; }
      var pr = document.getElementById("prompt");
      var wh = document.getElementById("promptWhere");
      var tx = document.getElementById("promptText");
      var chat = document.getElementById("chat");
      var cmd = document.getElementById("cmd");
      var nv = document.querySelector("nav");
      return {
        vp: vp[0],
        prompt: box(pr), where: box(wh), whereTxt: wh ? JSON.stringify((wh.textContent||"").slice(0,120)) : null,
        whereCss: wh ? (getComputedStyle(wh).whiteSpace + " | minw=" + getComputedStyle(wh).minWidth + " | flex=" + getComputedStyle(wh).flex) : null,
        tx: box(tx), txTxt: tx ? (tx.textContent||"").slice(0,60) : null,
        chat: box(chat), cmd: box(cmd), nav: box(nv),
        bodySW: document.body.scrollWidth, bodyCW: document.body.clientWidth
      };
    }, vp);
    out.push(r);
    await p.close();
  }
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "where-report.json"), JSON.stringify(out, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
