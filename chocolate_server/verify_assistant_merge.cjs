const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  const errs = [];
  p.on("pageerror", e => errs.push("pageerror: " + e.message));
  p.on("console", m => { if (m.type() === "error") errs.push("console: " + m.text()); });
  await p.goto("http://127.0.0.1/assistant", { waitUntil: "networkidle" });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => ({
    joyRow: !!document.getElementById("joyrow"),
    joySessions: !!document.getElementById("joy-sessions"),
    joyState: (document.getElementById("joy-state")||{}).textContent,
    joyAbortDisabled: (document.getElementById("joy-abort")||{}).disabled,
    bjRoot: !!document.getElementById("bjRoot"),
    bjBot: !!document.getElementById("bjBot"),
    bjBotWrap: !!document.getElementById("bjBotWrap"),
    railTabs: document.querySelectorAll("[data-tab]").length,
    tools: document.querySelectorAll("#tools .tool").length,
    logTurns: document.querySelectorAll("#log .turn").length
  }));
  console.log(JSON.stringify(r, null, 2));
  console.log("errors:", errs.length ? errs : "none");
  await b.close();
})();
