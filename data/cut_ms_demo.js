const fs = require("fs");
const p = require("path").join(__dirname, "..", "pages", "ms.html");
const lines = fs.readFileSync(p, "utf8").split("\n");

// CSS block: from ".chatdemo{" to the line before "h2{"
const cs = lines.findIndex(l => l.trim() === ".chatdemo{");
const ce = lines.findIndex((l, i) => i > cs && l.trim() === "h2{");
if (cs < 0 || ce < 0) { console.log("css markers", cs, ce); process.exit(1); }
lines.splice(cs, ce - cs);
console.log("removed css " + (cs + 1) + ".." + ce);

// HTML block: the .chatdemo div
const hs = lines.findIndex(l => l.indexOf('class="chatdemo"') >= 0);
let depth = 0, he = -1;
for (let i = hs; i < lines.length; i++) {
  depth += (lines[i].match(/<div\b/g) || []).length - (lines[i].match(/<\/div>/g) || []).length;
  if (depth === 0) { he = i; break; }
}
if (hs < 0 || he < 0) { console.log("html markers", hs, he); process.exit(1); }
lines.splice(hs, he - hs + 1);
console.log("removed html " + (hs + 1) + ".." + (he + 1));

fs.writeFileSync(p, lines.join("\n"), "utf8");
console.log("written");

// time: real 2026-12-26T13:03:20.187Z  |  warped 2026-12-26T13:03:20.845Z (+00:00:00.479)  |  5.0x  |  saved 0.479s  |  real 00:00:00.239  |  modelled 00:00:00.718  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
