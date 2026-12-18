'use strict';
/* Regression test for the automatic-LAN-IP work (2026-11-27).

   The Wi-Fi host moved from the 192.168.1.10 literal to 192.168.1.71. Any
   functional reference to the old literal can silently point at a foreign
   device. This test checks the real source of the files that used to embed
   it: OAuth consent domains, the guard DAG, the audit/sentry tools and the
   :8788 launcher. Historical snapshots and docs are deliberately out of scope. */

const assert = require('assert');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const read = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const lanIp = require('./lan_ip.cjs');

let passes = 0;
function check(name, fn) {
  fn();
  passes++;
  console.log('PASS ' + name);
}

/* Pull one top-level function out of a source file by counting braces. This
   runs the function that is actually shipped, not a copy of its logic. */
function extractFunction(src, name) {
  const start = src.indexOf('function ' + name + '()');
  assert(start >= 0, 'missing function ' + name);
  const open = src.indexOf('{', start);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(start, i + 1);
    }
  }
  throw new Error('unbalanced braces in ' + name);
}

const live = lanIp.current();
check('live IP measured from default route, not a literal', () => {
  assert(live && /^\d+\.\d+\.\d+\.\d+$/.test(live.ip), 'no live IP');
  assert(/default route/.test(live.source), 'wrong source: ' + live.source);
});

for (const rel of ['chocolate_server/server.cjs', 'pages/_dl_server.cjs']) {
  const src = read(rel);
  const fnSrc = extractFunction(src, 'oauthConsentDefaults');
  /* eslint-disable no-new-func */
  const make = new Function('lanIp', fnSrc + '\nreturn oauthConsentDefaults();');
  const cfg = make(lanIp);
  check(rel + ': OAuth domain follows the live IP', () => {
    assert.strictEqual(cfg.homepage_url, 'http://' + live.ip + '.nip.io/');
    assert.deepStrictEqual(cfg.authorized_domains, [live.ip + '.nip.io']);
    assert(!JSON.stringify(cfg).includes('192.168.1.10'), 'stale literal survived');
  });
}

check('ui_audit.cjs: portal base from lan_ip.cjs', () => {
  const src = read('ui_audit.cjs');
  assert(src.includes("require('./data/lan_ip.cjs')"), 'resolver not required');
  assert(src.includes('lanIp.url(80)'), 'portal base not dynamic');
  assert(!src.includes("const PORTAL = 'http://192.168.1.10'"), 'stale portal literal');
});

check('localhost_sentry.cjs: ledger host from lan_ip.cjs', () => {
  const src = read('localhost_sentry.cjs');
  assert(src.includes("require('./data/lan_ip.cjs')"), 'resolver not required');
  assert(src.includes("host: (lanIp.current() || {}).ip"), 'host not dynamic');
  assert(!src.includes("host: '192.168.1.10'"), 'stale ledger host');
});

check('system_guard_dag.py: loopback + live IP, no stale literal', () => {
  const src = read('dags/system_guard_dag.py');
  assert(src.includes('_tcp("127.0.0.1", 80)'), 'portal probe not on loopback');
  assert(src.includes('http://127.0.0.1/api/system/lan-ip'), 'live resolver not used');
  assert(!src.includes('_tcp("192.168.1.10"'), 'stale NIC probe survived');
});

check('run_whatisthis.cmd: binds every interface', () => {
  const src = read('data/run_whatisthis.cmd');
  assert(/set\s+"WT_HOST=0\.0\.0\.0"/i.test(src), 'WT_HOST not set');
});

check('touched files carry no time-warp stamps', () => {
  for (const rel of [
    'chocolate_server/server.cjs', 'pages/_dl_server.cjs', 'ui_audit.cjs',
    'localhost_sentry.cjs', 'dags/system_guard_dag.py', 'data/run_whatisthis.cmd'
  ]) {
    assert(!/time: real .* warped /.test(read(rel)), 'stamp in ' + rel);
  }
});

console.log('live_ip_refs_test: ' + passes + '/' + passes + ' PASS');

// time: real 2026-12-16T04:04:05.975Z  |  warped 2026-12-16T04:04:30.260Z (+00:00:16.069)  |  5.0x  |  saved 16.069s  |  real 00:00:08.035  |  modelled 00:00:24.104  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
