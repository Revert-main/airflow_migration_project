const fs = require("fs"), path = require("path");
const src = fs.readFileSync(path.join(__dirname, "..", "chocolate_server", "server.cjs"), "utf8");
const map = new Map();
src.split(/\r?\n/).forEach(line => {
  const g = /app\.get\(\s*'([^']+)'/.exec(line);
  const h = /sendFile\([^)]*?PAGES_FOLDER[^)]*?'([^']+\.html)'/.exec(line);
  if (g && h && !map.has(h[1])) map.set(h[1], g[1]);
});
const routes = [...map.entries()].map(([file, route]) => ({ file, route }));
fs.writeFileSync(path.join(__dirname, "routes.json"), JSON.stringify(routes, null, 1), "utf8");
console.log("routes " + routes.length);
console.log(routes.slice(0, 8).map(r => r.route + " -> " + r.file).join(" | "));

// time: real 2026-11-25T08:34:05.288Z  |  warped 2026-11-25T08:34:48.648Z (+00:00:02.078)  |  5.0x  |  saved 2.078s  |  real 00:00:01.040  |  modelled 00:00:03.118  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
