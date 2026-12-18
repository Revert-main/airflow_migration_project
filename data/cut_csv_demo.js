const fs = require("fs");
const p = require("path").join(__dirname, "..", "pages", "apidb.html");
const src = fs.readFileSync(p, "utf8");
const lines = src.split("\n");

// 1) drop the #csvCard block (div depth walk from its opening line)
let start = lines.findIndex(l => l.indexOf('id="csvCard"') >= 0);
if (start < 0) { console.log("no csvCard"); process.exit(1); }
let depth = 0, end = -1;
for (let i = start; i < lines.length; i++) {
  const opens = (lines[i].match(/<div\b/g) || []).length;
  const closes = (lines[i].match(/<\/div>/g) || []).length;
  depth += opens - closes;
  if (depth === 0) { end = i; break; }
}
if (end < 0) { console.log("card close not found"); process.exit(1); }
lines.splice(start, end - start + 1);
console.log("removed html lines " + (start + 1) + ".." + (end + 1));

// 2) drop the CSV demo JS block
const s2 = lines.findIndex(l => l.indexOf("// ---- CSV demo") >= 0);
const s3 = lines.findIndex(l => l.indexOf("window.__apiDbPage") >= 0);
if (s2 < 0 || s3 < 0 || s3 < s2) { console.log("js markers not found", s2, s3); process.exit(1); }
lines.splice(s2, s3 - s2);
console.log("removed js lines " + (s2 + 1) + ".." + s3);

// 3) drop the two names from the page export
const si = lines.findIndex(l => l.indexOf("window.__apiDbPage") >= 0);
lines[si] = lines[si].replace(", loadCsv, paintCsv", "");

fs.writeFileSync(p, lines.join("\n"), "utf8");
console.log("written");

// time: real 2026-12-16T04:04:05.184Z  |  warped 2026-12-16T04:04:27.888Z (+00:00:14.489)  |  5.0x  |  saved 14.489s  |  real 00:00:07.244  |  modelled 00:00:21.733  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
