const http = require('http');
function get(path) {
  return new Promise((resolve) => {
    const t0 = Date.now();
    const r = http.get({ host: '127.0.0.1', port: 80, path }, (res) => {
      let b = '';
      res.on('data', (d) => { b += d; });
      res.on('end', () => resolve({ status: res.statusCode, body: b, ms: Date.now() - t0 }));
    });
    r.on('error', (e) => resolve({ status: 0, body: e.message, ms: 0 }));
    r.setTimeout(30000, () => { r.destroy(); resolve({ status: 0, body: 'timeout', ms: 0 }); });
  });
}
const checks = [];
function add(name, ok, info) { checks.push({ name, ok, info }); }
function sleep(ms) { return new Promise(r => setTimeout(r, ms)); }

(async () => {
  // --- Task A: home live services ---
  let r = await get('/');
  const okViewIdx = r.body.indexOf('id="okView"');
  const pillsIdx = r.body.indexOf('id="stPills"');
  const loginIdx = r.body.indexOf('id="loginView"');
  add('A1 home 200', r.status === 200, 'status=' + r.status);
  add('A2 statusBox outside loginView', pillsIdx > -1 && loginIdx > -1 && pillsIdx > okViewIdx, 'loginView@' + loginIdx + ' okView@' + okViewIdx + ' stPills@' + pillsIdx);
  add('A3 pills render as <a> links', r.body.indexOf("'<a class=\"pill \"") > -1 || r.body.indexOf("'<a class=\"pill '") > -1, 'anchor template present');
  add('A4 clickable pill css', r.body.indexOf('a.pill:hover') > -1, 'a.pill:hover');

  // --- Task B: ai_fix field ---
  r = await get('/api/html-check?history=5');
  let d = {};
  try { d = JSON.parse(r.body); } catch (e) {}
  add('B1 html-check 200', r.status === 200, 'status=' + r.status);
  add('B2 ai_fix field exists', !!(d.ai_fix && typeof d.ai_fix.running === 'boolean'), JSON.stringify(d.ai_fix && { running: d.ai_fix.running, model: d.ai_fix.model, cooldown_min: d.ai_fix.cooldown_min }));
  const openBefore = d.history ? d.history.open : null;
  add('B3 report present', !!(d.report && d.report.status), 'status=' + (d.report && d.report.status) + ' open_before=' + openBefore);

  // --- wait for boot scan -> auto-fix -> aifix rescan cycle ---
  let sawFixStart = false, sawFixDone = false, fixDoneAt = 0, lastState = '';
  let finalOpen = null, finalTrigger = '';
  const t0 = Date.now();
  while (Date.now() - t0 < 420000) {
    r = await get('/api/html-check?history=5');
    try { d = JSON.parse(r.body); } catch (e) { d = {}; }
    const af = d.ai_fix || {};
    const state = 'scan=' + (d.running ? 'run' : 'idle') + ' fix=' + (af.running ? 'RUN' : (af.last ? (af.last.ok ? 'OK(exit=' + af.last.exit + ')' : 'FAIL:' + (af.last.error || 'exit=' + af.last.exit)) : 'none')) +
      ' open=' + (d.history ? d.history.open : '?') + ' fixed_total=' + (d.history ? d.history.total_fixed : '?') + ' trigger=' + (d.last_log && d.last_log.trigger || '?');
    if (state !== lastState) { console.log('  [' + Math.round((Date.now() - t0) / 1000) + 's] ' + state); lastState = state; }
    if (af.running || (af.last && !af.last.finished_at)) sawFixStart = true;
    finalOpen = d.history ? d.history.open : null;
    finalTrigger = (d.last_log && d.last_log.trigger) || '';
    if (!sawFixDone && af.last && (af.last.ok === true || af.last.ok === false) && !af.running && af.last.finished_at) {
      sawFixDone = true;
      fixDoneAt = Date.now();
    }
    if (sawFixDone && finalTrigger === 'aifix' && !d.running) break;
    if (sawFixDone && Date.now() - fixDoneAt > 90000) break;
    if (!d.running && !af.running && !af.last && Date.now() - t0 > 45000) break; // scan done, no fix needed
    await sleep(5000);
  }
  add('B4 auto-fix cycle observed', sawFixDone || (!sawFixStart && openBefore === 0), 'start=' + sawFixStart + ' done=' + sawFixDone);
  if (sawFixDone) {
    const log = (d.ai_fix.last.log || []).join('\n');
    add('B5 fix produced results', d.ai_fix.last.ok === true || /FIXED/.test(log) || (d.ai_fix.last.fixed_lines || 0) > 0, 'exit=' + d.ai_fix.last.exit + ' fixed_lines=' + (d.ai_fix.last.fixed_lines || 0) + ' | ' + (d.ai_fix.last.log || []).slice(-2).join(' | ').replace(/\u001b\[[0-9;]*m/g, '').slice(0, 200));
    add('B6 rescan after fix (trigger=aifix)', finalTrigger === 'aifix', 'trigger=' + finalTrigger + ' open ' + openBefore + '→' + finalOpen);
    add('B7 open issues reduced', finalOpen != null && finalOpen < openBefore, 'open ' + openBefore + '→' + finalOpen);
  } else {
    add('B5 fix run exit=0', false, 'no fix attempt observed');
    add('B6 rescan after fix (trigger=aifix)', false, 'trigger=' + finalTrigger);
    add('B7 open issues reduced', false, 'open ' + openBefore + '→' + finalOpen);
  }

  console.log('');
  let pass = 0;
  for (const c of checks) {
    console.log((c.ok ? 'PASS' : 'FAIL') + ' | ' + c.name + ' | ' + (c.info || ''));
    if (c.ok) pass++;
  }
  console.log('');
  console.log('RESULT ' + pass + '/' + checks.length + (pass === checks.length ? ' ALL_PASS' : ' HAS_FAIL'));
  process.exit(pass === checks.length ? 0 : 1);
})();

// time: real 2026-12-16T04:04:06.463Z  |  warped 2026-12-16T04:04:31.726Z (+00:00:17.047)  |  5.0x  |  saved 17.047s  |  real 00:00:08.523  |  modelled 00:00:25.570  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
