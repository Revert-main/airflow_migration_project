'use strict';
/* End-to-end test of the token fix against the LIVE portal:
   1. mint a throwaway token via /token/new (full value returned once — OK)
   2. list it: must carry id + masked hint, NEVER the full token
   3. revoke by id: must succeed and flip it to REVOKED
   Never touches any existing token; the throwaway is the only one it acts on. */
const BASE = 'http://127.0.0.1';

async function j(path, opts) {
  const r = await fetch(BASE + path, opts);
  const body = await r.text();
  let parsed; try { parsed = JSON.parse(body); } catch (e) { parsed = { _raw: body }; }
  return { status: r.status, body: parsed };
}

(async () => {
  let fail = 0;
  const t = (label, cond, extra) => { console.log((cond ? '  ok   ' : '  FAIL ') + label + (extra ? '  ' + extra : '')); if (!cond) fail++; };

  // 1. mint
  const mk = await j('/token/new', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name: 'leakfix-probe' })
  });
  t('mint /token/new -> 200 + full token once', mk.status === 200 && /^sara-[0-9a-f]{32}$/.test(mk.body.token || ''), 'got status ' + mk.status);
  const full = mk.body.token;
  if (!full) { console.log('  abort: no token minted'); process.exit(1); }

  // 2. list must not expose the full value, but must carry id + masked hint
  const ls = await j('/token/list');
  const mine = (ls.body.tokens || []).find(x => x.name === 'leakfix-probe');
  t('list finds the throwaway', !!mine);
  t('list carries a stable id', !!mine && /^[0-9a-f]{16}$/.test(mine.id), mine && 'id=' + mine.id);
  t('list hint is masked (not full token)', !!mine && mine.hint === full.slice(5, 11) + '...' + full.slice(-4), mine && 'hint=' + mine.hint);
  const listStr = JSON.stringify(ls.body);
  t('full token absent from /token/list body', listStr.indexOf(full) === -1);

  // 3. revoke by id
  const rv = await j('/token/revoke', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: mine.id })
  });
  t('revoke by id -> 200 ok', rv.status === 200 && rv.body.ok === true, 'status ' + rv.status + ' body ' + JSON.stringify(rv.body));

  // 4. confirm it is now REVOKED and inactive
  const ls2 = await j('/token/list');
  const after = (ls2.body.tokens || []).find(x => x.name === 'leakfix-probe');
  t('throwaway now inactive', !!after && after.active === false);

  console.log(fail ? ('\n' + fail + ' FAIL') : '\nall assertions pass');
  process.exit(fail ? 1 : 0);
})();

// time: real 2026-12-16T04:04:06.575Z  |  warped 2026-12-16T04:04:32.062Z (+00:00:17.271)  |  5.0x  |  saved 17.271s  |  real 00:00:08.635  |  modelled 00:00:25.906  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
