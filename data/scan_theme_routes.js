const { chromium } = require("playwright");
const fs = require("fs"), path = require("path");
const routes = JSON.parse(fs.readFileSync(path.join(__dirname, "routes.json"), "utf8"));
/* Where the portal is. Was hardcoded to http://192.168.1.52, which stopped existing
   when the Wi-Fi lease changed and made every route look like it failed to load.
   Override with PORTAL_BASE when scanning a host that is not this one. */
const base = process.env.PORTAL_BASE || "http://127.0.0.1";
(async () => {
  const b = await chromium.launch({ headless: true });
  const bad = [];
  let ok = 0;
  for (const r of routes) {
    const p = await b.newPage({ viewport: { width: 1366, height: 768 } });
    try {
      await p.goto(base + r.route, { waitUntil: "domcontentloaded", timeout: 30000 });
      await p.waitForTimeout(1000);
      const s = await p.evaluate(() => {
        const h = document.documentElement, cs = getComputedStyle(h);
        return {
          theme: !!document.querySelector('link[href*="sara-theme.css"]'),
          aurora: cs.backgroundImage.indexOf("radial-gradient") >= 0,
          htmlBg: cs.backgroundColor,
          bodyBg: getComputedStyle(document.body).backgroundColor,
          color: getComputedStyle(document.body).color
        };
      });
      if (s.theme && s.aurora && s.bodyBg === "rgba(0, 0, 0, 0)") ok++;
      else bad.push({ route: r.route, file: r.file, ...s });
    } catch (e) { bad.push({ route: r.route, file: r.file, err: e.message.slice(0, 70) }); }
    await p.close();
  }
  console.log("THEMED " + ok + "/" + routes.length);
  bad.forEach(x => console.log(JSON.stringify(x)));
  await b.close();
})().catch(e => { console.error("FAIL " + e.message); process.exit(1); });

// time: real 2026-12-11T07:27:44.893Z  |  warped 2026-12-11T07:27:46.376Z (+00:00:00.852)  |  5.0x  |  saved 0.852s  |  real 00:00:00.426  |  modelled 00:00:01.278  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
