const fs = require('fs');

/* The portal's LAN address used to be written into the page text in five places. It
   was 192.168.1.52; the Wi-Fi lease changed and every one of those strings became a
   link to nothing while the portal itself was fine. A page that displays its own
   address should read it from the browser, not carry a copy that can rot.

   Both shapes become a span the page fills from location:
     http://192.168.1.52   ->  <span data-portal></span>   (full base URL)
     192.168.1.52           ->  <span data-host></span>     (bare host, inside prose)

   The lookbehind only rejects a preceding digit or dot, not a letter: the real text
   reads "portal192.168.1.52", so \w would have made the rule match nothing at all —
   which is what happened on the first attempt, silently. */
const PAGES_DIR = require('path').join(__dirname, '..', 'pages');
const PAGES = ['airflow.html', 'guide-access.html', 'index.html', 'hub.html'];

const OLD_URL = /http:\/\/192\.168\.1\.52(?=[\/"'\s<]|$)/g;
const OLD_HOST = /(?<![\d.])192\.168\.1\.52(?![\d.])/g;

const FILLER = `<script>
/* Fill the portal's own address into any [data-portal] / [data-host] the page carries,
   from the address the browser actually reached. Never a hardcoded address.

   Observed rather than run once: several of these spans are injected later by the
   card builders, so a single pass at DOMContentLoaded left them blank — the text
   silently disappeared instead of showing the old address, which is a worse bug than
   the one being fixed. */
(function () {
  function fill() {
    var host = location.hostname || 'localhost';
    var base = location.origin || ('http://' + host);
    document.querySelectorAll('[data-portal]').forEach(function (el) { el.textContent = base; });
    document.querySelectorAll('[data-host]').forEach(function (el) { el.textContent = host; });
  }
  fill();
  document.addEventListener('DOMContentLoaded', fill);
  window.addEventListener('load', fill);
  try {
    new MutationObserver(fill).observe(document.documentElement, { childList: true, subtree: true });
  } catch (e) { /* very old browser: the load handler above still covers it */ }
})();
</script>`;

let touched = 0;
for (const name of PAGES) {
  const file = require('path').join(PAGES_DIR, name);
  let src;
  try { src = fs.readFileSync(file, 'utf8'); }
  catch (e) { console.log('MISSING ' + file); continue; }
  const before = src;

  src = src.replace(OLD_URL, '<span data-portal></span>');
  src = src.replace(OLD_HOST, '<span data-host></span>');

  if (src === before) { console.log('unchanged ' + name); continue; }
  if (!src.includes('Fill the portal')) {
    src = src.replace('</body>', FILLER + '\n</body>');
  }
  fs.writeFileSync(file, src, 'utf8');
  touched++;
  console.log('updated ' + name);
}
console.log(touched + ' file(s) updated');

// time: real 2026-12-16T04:04:05.907Z  |  warped 2026-12-16T04:04:30.058Z (+00:00:15.936)  |  5.0x  |  saved 15.936s  |  real 00:00:07.967  |  modelled 00:00:23.903  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
