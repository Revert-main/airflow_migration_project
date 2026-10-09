const { chromium } = require("playwright");
const URL = "http://127.0.0.1/assistant";
(async () => {
  const b = await chromium.launch();
  let pass = 0, fail = 0;
  const bad = [];
  for (const vp of [[1920,1080],[1280,900],[820,1100],[390,844]]) {
    const [w,h] = vp;
    const p = await b.newPage({ viewport: { width: w, height: h } });
    const errs = [];
    p.on("pageerror", e => errs.push(e.message));
    await p.goto(URL, { waitUntil: "networkidle" });
    await p.waitForTimeout(1800);
    const checks = await p.evaluate(() => {
      const bot = document.getElementById("bjBot");
      const arms = bot ? [...bot.querySelectorAll(".mx-arm")] : [];
      const sized = arms.filter(a => {
        const r = a.getBoundingClientRect();
        return r.width > 0 && r.height > 0;
      }).length;
      const anims = new Set();
      if (bot) {
        for (const el of [bot, ...bot.querySelectorAll(".mx-arm, .mx-forearm")]) {
          if (!el.getAnimations) continue;
          for (const a of el.getAnimations()) if (a.animationName) anims.add(a.animationName);
        }
      }
      return {
        joy: !!document.getElementById("joyrow"),
        bjBot: !!bot,
        arms: arms.length,
        armsSized: sized,
        anims: [...anims],
        rail: document.querySelectorAll("[data-tab]").length,
        overflow: document.documentElement.scrollWidth - document.documentElement.clientWidth
      };
    });
    const ok = checks.joy && checks.bjBot && checks.arms === 2
      && checks.armsSized === 2 && checks.anims.length >= 2
      && checks.rail === 6 && checks.overflow <= 0 && errs.length === 0;
    console.log(`${w}x${h}  ${ok ? "PASS" : "FAIL"}  ` +
      `joy=${checks.joy} bjBot=${checks.bjBot} arms=${checks.armsSized}/${checks.arms} ` +
      `anim=${checks.anims.join(",") || "-"} rail=${checks.rail} overflow=${checks.overflow} err=${errs.length}`);
    ok ? pass++ : fail++;
    if (!ok) bad.push(`${w}x${h}`);
    await p.close();
  }
  console.log(`\n${pass}/${pass + fail} passed${bad.length ? "\nfailed: " + bad.join(", ") : ""}`);
  await b.close();
})();
