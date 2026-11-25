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
    photalRow: !!document.getElementById("photalrow"),
    photalSessions: !!document.getElementById("photal-sessions"),
    photalState: (document.getElementById("photal-state")||{}).textContent,
    photalAbortDisabled: (document.getElementById("photal-abort")||{}).disabled,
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

// time: real 2026-10-26T15:11:19.096Z  |  warped 2026-10-26T15:13:02.537Z (+00:01:43.442)  |  5.0x  |  saved 103.442s  |  real 00:00:51.720  |  modelled 00:02:35.162  |  timesession: saved by the session that wrote it
