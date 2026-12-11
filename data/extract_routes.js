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

// time: real 2026-12-11T07:27:44.749Z  |  warped 2026-12-11T07:27:45.944Z (+00:00:00.564)  |  5.0x  |  saved 0.564s  |  real 00:00:00.282  |  modelled 00:00:00.846  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
