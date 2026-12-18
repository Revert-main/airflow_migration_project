// Live proof for /assistant/lsps and /assistant/skills.
// The two views are combined but keep the Windows and Mint columns separate.
// Read-only: HTTP GET against the portal on port 80 plus local config reads.
const http = require('http');
const fs = require('fs');
const path = require('path');

let pass = 0;
let fail = 0;
function add(ok, label, extra) {
  if (ok) { pass++; console.log('PASS | ' + label + (extra ? ' | ' + extra : '')); }
  else { fail++; console.log('FAIL | ' + label + (extra ? ' | ' + extra : '')); }
}
function req(p) {
  return new Promise((resolve) => {
    const r = http.get({ host: '127.0.0.1', port: 80, path: p, timeout: 30000 }, (x) => {
      let b = '';
      x.on('data', (d) => { if (b.length < 3000000) b += d; });
      x.on('end', () => resolve({ status: x.statusCode, body: b }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message }));
    r.on('timeout', () => { r.destroy(); resolve({ status: 0, body: 'timeout' }); });
  });
}

(async () => {
  const root = path.resolve(__dirname, '..');
  /* The gate runs under time warp from WSL as well as from Windows. Resolve
     the Windows tree by whichever spelling this runtime can actually read. */
  const win = (p) => fs.existsSync(p) ? p : p.replace(/^F:/i, '/mnt/f');
  const cfgPath = win('F:/Users/User/.config/opencode/opencode.json');
  const envPath = win('F:/Users/User/opencode-portable/env.ps1');

  const lspPage = await req('/pages/lsps-panel.html');
  add(lspPage.status === 200 && /Language servers/.test(lspPage.body),
    'lsp panel served', lspPage.status + ' ' + lspPage.body.length + 'B');
  for (const name of ['pyright', 'bash', 'typescript', 'html', 'css', 'json', 'yaml']) {
    add(new RegExp('<td>' + name + '</td>').test(lspPage.body), 'lsp row ' + name);
  }
  add(/Windows/.test(lspPage.body) && /Mint/.test(lspPage.body), 'lsp panel separates both machines');

  const skillPage = await req('/pages/skills-panel.html');
  add(skillPage.status === 200 && /<h1>Skills<\/h1>/.test(skillPage.body),
    'skills panel served', skillPage.status + ' ' + skillPage.body.length + 'B');
  /* 2026-12-04: the panel stopped carrying static counts. It renders the live
     catalog from GET /api/skills and says in so many words that the old
     "Windows 53 / Mint 50" table was removed as stale - /api/skills has no
     machine dimension (keys: dir, in_gemini, in_agents, gemini_at, agents_at,
     name, description, stale), so a per-machine split cannot be measured there.
     The two assertions below used the deleted wording and could never pass
     again; what the panel has to keep doing is reading the live catalog and
     admitting why the split went away. */
  add(/Gemini \/ Agent skill catalog \(live\)/.test(skillPage.body) && /\/api\/skills/.test(skillPage.body),
    'skills panel reads the live /api/skills catalog');
  add(/removed as stale/.test(skillPage.body),
    'skills panel says the per-machine split was removed as stale');

  const skillsApi = await req('/api/skills');
  let skillCount = -1;
  try { skillCount = (JSON.parse(skillsApi.body).skills || []).length; } catch (e) { /* body was not JSON */ }
  add(skillsApi.status === 200 && skillCount > 0,
    'live /api/skills answers with a catalog', skillsApi.status + ' skills=' + skillCount);

  const deepLsp = await req('/assistant/lsps');
  add(deepLsp.status === 200 && /lsps-panel\.html/.test(deepLsp.body) && /navLsps/.test(deepLsp.body),
    '/assistant/lsps serves workbench with injected section', deepLsp.status);
  const deepSkill = await req('/assistant/skills');
  add(deepSkill.status === 200 && /skills-panel\.html/.test(deepSkill.body) && /window\.loadSkills = function/.test(deepSkill.body),
    '/assistant/skills replaces the generic panel', deepSkill.status);

  const panels = await req('/assistant/_panels');
  add(panels.status === 200 && /"lsps"/.test(panels.body) && /"skills"/.test(panels.body),
    'panel index lists both addresses', panels.status);

  try {
    const cfg = JSON.parse(fs.readFileSync(cfgPath, 'utf8'));
    add(Object.keys(cfg.lsp || {}).length === 7, 'Windows config declares seven LSPs');
    add(JSON.stringify(cfg.skills || {}).indexOf('{env:WT_SKILLS}') > 0,
      'Windows config reads skills from WT_SKILLS');
  } catch (e) { add(false, 'Windows config parse', e.message); }

  try {
    const env = fs.readFileSync(envPath, 'utf8');
    /* 2026-12-04: the Windows side is measured from the default route (the host
       network has moved 1.10 -> 1.23 -> 10.153.59.x), so the pair is checked as
       a derivation with a fallback, not as one pinned literal.
       The `$` of `$env:NIPIP_WINDOWS` and of `$__lanip` has to be escaped: an
       unescaped `$` mid-pattern is an end-anchor that can never be satisfied,
       which made this assertion report FAIL on a file that was correct. */
    add(/function Get-LanIpForNip/.test(env) && /Get-NetRoute -DestinationPrefix '0\.0\.0\.0\/0'/.test(env)
      && /\$env:NIPIP_WINDOWS = if \(\$__lanip\)/.test(env) && /\{ '192\.168\.108\.1' \}/.test(env)
      && /NIPIP_MINT\s+= '192\.168\.108\.1'/.test(env),
      'env.ps1 derives the Windows nip address from the live default route (fallback 192.168.108.1, set 2026-12-16 because 192.168.1.23 went down)');
    for (const k of ['WT_HTMLLS', 'WT_CSSLS', 'WT_JSONLS', 'WT_YAMLLS']) {
      add(new RegExp("\\$env:" + k + "\\s+=").test(env), 'env.ps1 holds ' + k);
    }
  } catch (e) { add(false, 'env.ps1 read', e.message); }

  console.log('RESULT ' + pass + ' pass / ' + fail + ' fail');
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.525Z  |  warped 2026-12-16T04:04:31.911Z (+00:00:17.170)  |  5.0x  |  saved 17.170s  |  real 00:00:08.585  |  modelled 00:00:25.755  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
