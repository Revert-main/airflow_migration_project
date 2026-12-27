/* Compile every inline <script> of the assistant workbench WITHOUT running it.
 *
 * vm.Script parses the whole block, so a broken edit in the served copy
 * (D:\part2\thiscode_agent\web_ui\index.html) shows up here as a SyntaxError
 * instead of as a dead Runtime panel in the browser. Scripts with src= are
 * skipped: they are other files and are parsed by their own loader.
 *
 * Usage: node data/webui_syntax_check.cjs [path-to-index.html]
 */
const fs = require('fs');
const vm = require('vm');

const file = process.argv[2] || 'D:\\part2\\thiscode_agent\\web_ui\\index.html';
if (!fs.existsSync(file)) {
    console.log('FAIL: no such file ' + file);
    process.exit(2);
}
const html = fs.readFileSync(file, 'utf8');
const re = /<script\b([^>]*)>([\s\S]*?)<\/script>/gi;
let m, i = 0, bad = 0, checked = 0;
while ((m = re.exec(html)) !== null) {
    const attrs = m[1] || '';
    i++;
    if (/\bsrc\s*=/i.test(attrs)) continue;
    const body = m[2] || '';
    if (!body.trim()) continue;
    checked++;
    try {
        new vm.Script(body, { filename: file + '#script' + i });
    } catch (e) {
        bad++;
        console.log('FAIL script#' + i + ' (chars ' + body.length + '): ' + e.message);
    }
}
console.log((bad ? 'FAIL' : 'OK') + ': ' + checked + ' inline scripts checked, ' +
    bad + ' broken (file ' + html.length + ' chars)');
process.exit(bad ? 1 : 0);

// time: real 2026-12-26T13:03:20.533Z  |  warped 2026-12-26T13:03:21.881Z (+00:00:01.169)  |  5.0x  |  saved 1.169s  |  real 00:00:00.585  |  modelled 00:00:01.754  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
