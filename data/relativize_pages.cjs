'use strict';
/* Rewrite /pages/x.css → x.css and /pages/x.js → x.js in pages/*.html.
 *
 * Why: the pages are served at the ROOT (/guide, not /pages/guide.html), so a relative
 * asset path would ask for /guide.css — which the server did not serve. That is why
 * every page reached for /pages/... instead: the absolute form was the only one that
 * worked over http.
 *
 * The cost is that a file:// page loads nothing at all. Chrome resolves a leading slash
 * against the filesystem root, /pages/guide.css is not there, and with no stylesheet the
 * page inherits whatever the OS paints — dark on a machine in dark mode — with the
 * browser's default black text. That is the "wrong display mode" people reported, and it
 * looks identical on every machine set to dark.
 *
 * Both need to work, so the links go relative and server.cjs gains a root fallback for
 * the same folder (registered after every page route, so a route still wins). One set of
 * markup, correct in both places, instead of two copies.
 *
 * Only /pages/ links are touched. The other absolute references in these files are app
 * routes — /api/..., /hub, nav targets — which have no meaning off a server and are left
 * alone rather than half-rewritten.
 */
const fs = require('fs');
const path = require('path');

const PAGES = process.argv[2] || path.join(__dirname, '..', 'pages');
const files = fs.readdirSync(PAGES).filter(f => /\.html?$/i.test(f)).sort();

let touchedFiles = 0, changedLinks = 0;
const leftovers = [];

for (const f of files) {
    const full = path.join(PAGES, f);
    const before = fs.readFileSync(full, 'utf8');
    let n = 0;
    const after = before
        .replace(/((?:href|src))="\/pages\/([^"]+)"/g, (m, attr, rest) => { n++; return attr + '="' + rest + '"'; })
        .replace(/((?:href|src))='\/pages\/([^']+)'/g, (m, attr, rest) => { n++; return attr + "='" + rest + "'"; });
    if (n === 0) continue;
    fs.writeFileSync(full, after, 'utf8');
    touchedFiles++;
    changedLinks += n;
    /* Anything still absolute under /pages/ in this file is a form the pattern above
       did not match — reported rather than quietly left, because a page half-rewritten
       is exactly the failure being fixed. */
    const left = after.match(/(?:href|src)=["']\/pages\//g);
    if (left) leftovers.push(f + ' (' + left.length + ')');
}

console.log('  files rewritten : ' + touchedFiles + ' of ' + files.length);
console.log('  links made relative : ' + changedLinks);
console.log('  still absolute under /pages/ : ' + (leftovers.length ? leftovers.join(', ') : 'none'));
process.exit(leftovers.length ? 1 : 0);

// time: real 2026-11-25T08:34:06.191Z  |  warped 2026-11-25T08:34:51.357Z (+00:00:03.884)  |  5.0x  |  saved 3.884s  |  real 00:00:01.943  |  modelled 00:00:05.827  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
