const path = require("path");
const fs = require("fs");
let pw;
try { pw = require("playwright"); } catch (e) { pw = require("playwright-core"); }
const URL_ = "http://127.0.0.1/assistant";
const SEL = ["[data-sara-tool-status]", "#sswRoot", "#wtTopics", "#wtToggle",
             "#tbState", "#clock", "#wsTabs", "#taskbar", "#prompt",
             "#chat > .composer", "#chat > .toolbar", "#mainTb", "nav", "#cmd", "#chat"];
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
  for (const vp of [[1920,1080],[1024,768],[820,1100],[390,844]]) {
    const p = await b.newPage({ viewport: { width: vp[0], height: vp[1] } });
    await p.goto(URL_, { waitUntil: "load", timeout: 40000 });
    await p.waitForTimeout(2200);
    const r = await p.evaluate(function (arg) {
      var SEL = arg.SEL, vw = arg.vw, vh = arg.vh;
      function vis(el){ var s=getComputedStyle(el);
        if(s.display==="none"||s.visibility==="hidden"||+s.opacity===0) return false;
        var b=el.getBoundingClientRect(); return b.width>0&&b.height>0; }
      var rows = [];
      SEL.forEach(function(sel){
        var el = document.querySelector(sel);
        if(!el){ rows.push({sel:sel, missing:true}); return; }
        if(!vis(el)){ rows.push({sel:sel, hidden:true}); return; }
        var b = el.getBoundingClientRect();
        var r = {sel:sel, l:Math.round(b.left), t:Math.round(b.top),
                 r:Math.round(b.right), bo:Math.round(b.bottom),
                 w:Math.round(b.width), h:Math.round(b.height)};
        r.offR = r.r > vw + 1; r.offL = r.l < -1;
        r.offB = r.bo > vh + 1; r.offT = r.t < -1;
        rows.push(r);
      });
      return {vw:vw, vh:vh, docX: document.documentElement.scrollWidth - document.documentElement.clientWidth, rows:rows};
    }, {SEL:SEL, vw:vp[0], vh:vp[1]});
    out.push(r);
    await p.close();
  }
  fs.writeFileSync(path.join(__dirname, "..", "scratch", "chip-report.json"), JSON.stringify(out, null, 2));
  console.log("ok");
  await b.close();
  process.exit(0);
})();
