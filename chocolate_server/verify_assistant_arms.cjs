const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1440, height: 900 } });
  await p.goto("http://127.0.0.1/assistant", { waitUntil: "networkidle" });
  await p.waitForTimeout(2500);
  const r = await p.evaluate(() => {
    const bot = document.getElementById("bjBot");
    const out = { found: !!bot, arms: 0, sized: 0, anims: [] };
    if (!bot) return out;
    const parts = [bot].concat([...bot.querySelectorAll(".mx-arm, .mx-forearm")]);
    out.arms = bot.querySelectorAll(".mx-arm").length;
    for (const el of parts) {
      const rc = el.getBoundingClientRect();
      if (rc.width > 0 && rc.height > 0) out.sized++;
      if (el.getAnimations) {
        for (const a of el.getAnimations()) {
          if (a.animationName && !out.anims.includes(a.animationName)) out.anims.push(a.animationName);
        }
      }
    }
    const wrap = document.getElementById("bjBotWrap");
    if (wrap) {
      const wr = wrap.getBoundingClientRect();
      out.wrap = { w: Math.round(wr.width), h: Math.round(wr.height) };
    }
    out.reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    return out;
  });
  console.log(JSON.stringify(r, null, 2));
  await b.close();
})();
