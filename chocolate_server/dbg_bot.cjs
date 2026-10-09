const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1280, height: 900 } });
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("console: " + m.text()); });
  await p.goto("http://127.0.0.1/ops.html", { waitUntil: "networkidle" });
  await p.waitForTimeout(1500);
  const r = await p.evaluate(() => ({
    bjRoot: !!document.getElementById("bjRoot"),
    bjTab: !!document.getElementById("bjTab"),
    bjBotWrap: !!document.getElementById("bjBotWrap"),
    bjBot: !!document.getElementById("bjBot"),
    bjModal: !!document.getElementById("bjModal"),
    scripts: Array.from(document.scripts).map(s=>(s.src||"inline").split("/").pop())
  }));
  console.log(JSON.stringify(r, null, 2));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
