'use strict';

/* Unit test for the /tools/portscan logic in chocolate_server/server.cjs.
 *
 * The scan lives inside a 1.1 MB Express app that binds :80 on require, so it
 * cannot be required directly. This slices the constants and the pure helpers
 * back out of the source and runs them against the real netstat/tasklist output
 * of this machine -- which is the only way to tell a classification bug from a
 * machine that is simply in a different state than the last sweep.
 *
 * Run:  node data/portscan_test.cjs
 */

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SERVER = path.join(__dirname, '..', 'chocolate_server', 'server.cjs');
const src = fs.readFileSync(SERVER, 'utf8');

function between(start, end) {
    const a = src.indexOf(start);
    if (a < 0) throw new Error('start marker not found: ' + start);
    const b = src.indexOf(end, a);
    if (b < 0) throw new Error('end marker not found: ' + end);
    return src.slice(a, b + end.length);
}

const checks = between('const TOOLS_PORT_CHECKS = [', '\n];');
const scan = between('const TOOLS_WORK_EXTRA_PORTS', 'dual_time: dualNow()\n    };\n}');

const sandbox = {
    require, console, Date, Map, Set, Math, JSON, Promise,
    parseInt, parseFloat, String, Number, Array, Object, RegExp, Error,
    execSync: require('child_process').execSync,
    http: require('http'),
    dualNow: () => ({ utc_plus_7: 'test' }),
    TOOLS_PORT_CHECKS: null
};
vm.createContext(sandbox);
vm.runInContext(checks + '\n' + scan + '\nthis.__api = { TOOLS_PORT_CHECKS, toolsPortScan, toolsIsWork, toolsIsEphemeral, toolsParseListeners, toolsPidNames };', sandbox);

const api = sandbox.__api;
let fails = 0;
function ok(cond, label) {
    if (cond) { console.log('  ok   ' + label); }
    else { fails++; console.log('  FAIL ' + label); }
}

console.log('TOOLS_PORT_CHECKS');
const ports = api.TOOLS_PORT_CHECKS;
ok(Array.isArray(ports) && ports.length > 0, 'is a non-empty array (' + ports.length + ' rows)');
ok(new Set(ports.map(p => p.port)).size === ports.length, 'no duplicate ports');
ok(ports.every(p => typeof p.port === 'number' && p.port > 0 && p.port <= 65535), 'every port in range');
ok(ports.every(p => typeof p.service === 'string' && p.service.length > 0), 'every row has a service label');
ok(ports.every(p => typeof p.group === 'string' && p.group.length > 0), 'every row has a group');
ok(ports.every(p => typeof p.page === 'string' && p.page.length > 0), 'every row has a page');
ok(ports.every(p => p.page === '-' || p.page.charAt(0) === '/'), 'every page is a route or -');
const groups = new Set(ports.map(p => p.group));
console.log('       groups: ' + [...groups].join(', '));
ok(groups.size >= 5, 'at least 5 groups (' + groups.size + ')');

/* The rows this pass was supposed to add -- each one was measured listening and
   absent from the old 17-row list. If one disappears the list has regressed. */
const required = [4096, 4196, 5433, 6379, 8082, 8088, 8193, 8793, 8794, 28894, 2122, 4097];
for (const p of required) ok(ports.some(x => x.port === p), 'contains newly-added port ' + p);
/* The original 17 must all survive the rework. */
for (const p of [80, 2121, 4040, 5000, 8000, 8022, 8090, 8091, 8092, 8095, 8096, 8098, 8097, 8192, 8788, 9931, 11434]) {
    ok(ports.some(x => x.port === p), 'kept original port ' + p);
}

console.log('classification');
ok(api.toolsIsWork(4096, 'opencode-cli') === true, 'opencode gateway is ours');
ok(api.toolsIsWork(8193, 'python') === true, 'duo http is ours');
ok(api.toolsIsWork(139, 'dllhost') === false, 'dllhost :139 is OS noise');
ok(api.toolsIsWork(4196, 'dllhost') === true, 'dllhost :4196 is the WSL relay, ours');
ok(api.toolsIsWork(902, 'vmware-authd') === false, 'vmware-authd is not ours');
ok(api.toolsIsWork(7679, 'GoogleDriveFS') === false, 'GoogleDriveFS is not ours');
ok(api.toolsIsWork(41343, 'LM Studio') === true, 'LM Studio on a random port is ours');
ok(api.toolsIsWork(42050, 'OneDrive.Sync.Service') === false, 'OneDrive is not ours');
ok(api.toolsIsWork(2122, 'node') === true, 'ftp extra port is ours');

console.log('ephemeral range');
ok(api.toolsIsEphemeral(49374) === true, '49374 (dynamic range) is ephemeral');
ok(api.toolsIsEphemeral(52270) === true, '52270 (dynamic range) is ephemeral');
ok(api.toolsIsEphemeral(41343) === false, '41343 (LM Studio) is a real service port');
ok(api.toolsIsEphemeral(80) === false, '80 is a real service port');
ok(api.toolsIsEphemeral(49152) === true, '49152 is the first dynamic port');
ok(api.toolsIsEphemeral(49151) === false, '49151 is still registered range');

console.log('listener parsing');
const sample = [
    '  TCP    0.0.0.0:80              0.0.0.0:0              LISTENING       59484',
    '  TCP    127.0.0.1:4096          0.0.0.0:0              LISTENING       44248',
    '  TCP    0.0.0.0:80              0.0.0.0:0              LISTENING       11111',
    '  TCP    127.0.0.1:50000         0.0.0.0:0              ESTABLISHED     99999',
    '  UDP    0.0.0.0:53              *:*                                    1234'
].join('\n');
const parsed = api.toolsParseListeners(sample);
ok(parsed.size === 2, 'only LISTENING tcp rows parsed, one row per port (' + parsed.size + ')');
ok(parsed.get(80) && parsed.get(80).pid === 59484, 'port 80 -> pid 59484 (first bind wins)');
ok(parsed.get(4096).addr === '127.0.0.1', 'address kept alongside the port');
ok(!parsed.has(50000), 'ESTABLISHED row ignored');
ok(api.toolsParseListeners('').size === 0, 'empty netstat does not throw');

console.log('live scan');
api.toolsPortScan().then(s => {
    ok(s.ok === true, 'scan returns ok');
    ok(Array.isArray(s.all) && s.all.length > 0, 'found listeners (' + s.all.length + ')');
    ok(s.all.every(e => typeof e.port === 'number' && typeof e.work === 'boolean'), 'every row has port + work flag');
    ok(s.summary.listening === s.all.length, 'summary.listening matches all.length');
    ok(s.summary.work + s.summary.os_noise === s.summary.listening, 'work + os_noise = listening');
    ok(s.summary.tracked === ports.length, 'summary.tracked matches the list (' + s.summary.tracked + ')');
    ok(s.summary.tracked_up + s.summary.tracked_down === s.summary.tracked, 'tracked_up + tracked_down = tracked');
    ok(s.untracked_work.every(e => e.work && !e.tracked), 'untracked_work really is untracked');
    ok(s.untracked_work.every(e => !e.ephemeral), 'untracked_work excludes ephemeral dynamic-range ports');
    ok(s.all.filter(e => e.port >= 49152).every(e => e.ephemeral), 'ports >= 49152 flagged ephemeral');
    ok(s.all.filter(e => e.port < 49152).every(e => !e.ephemeral), 'registered-range ports not flagged ephemeral');
    ok(s.down.every(d => !d.listening), 'down really is not listening');
    ok(s.all.filter(e => e.work).every(e => e.http !== undefined), 'every ours row carries an http field');
    ok(s.summary.ephemeral === s.all.filter(e => e.ephemeral).length, 'summary.ephemeral matches all.length');

    console.log('grouping');
    const VALID_GROUPS = new Set(['core','tunnel','airflow','wsl','models','dev','os']);
    ok(s.all.every(e => typeof e.group === 'string' && VALID_GROUPS.has(e.group)),
       'every listener carries a known group');
    ok(s.known.every(k => VALID_GROUPS.has(k.group)), 'every tracked port carries a group');
    ok(s.groups && typeof s.groups === 'object', 'scan returns a groups rollup');
    const gsum = s.groups;
    ok(Object.values(gsum).reduce((a,g) => a + g.listening, 0) === s.all.length,
       'group listening counts sum to all.length');
    ok(Object.values(gsum).reduce((a,g) => a + g.tracked, 0) === s.known.length,
       'group tracked counts sum to known.length');
    ok(Object.values(gsum).reduce((a,g) => a + g.down, 0) === s.down.length,
       'group down counts sum to down.length');
    /* A tracked port must land in the group its row declares, or the rollup and
       the table would disagree about which family a service belongs to. */
    ok(s.known.every(k => gsum[k.group] && gsum[k.group].ports.includes(k.port) || !k.listening),
       'listening tracked ports appear in their declared group');
    console.log('       groups: ' + Object.keys(gsum).map(g => g + '=' + gsum[g].listening).join(', '));

    console.log('');
    console.log('summary: ' + JSON.stringify(s.summary));
    console.log('tracked down: ' + (s.down.map(d => d.port + ' ' + d.service).join(', ') || 'none'));
    console.log('untracked work ports: ' + (s.untracked_work.map(u => u.port + '/' + u.process).join(', ') || 'none'));
    console.log('');
    console.log(fails === 0 ? 'ALL CHECKS PASSED' : fails + ' CHECK(S) FAILED');
    process.exit(fails === 0 ? 0 : 1);
}).catch(e => {
    /* netstat/tasklist are Windows commands. The portal runs under node.exe, so
       running this test anywhere else must fail the same way the guard does --
       with a message that says the probe broke, never with a silent all-down. */
    const msg = String(e.message || '');
    const isWindows = process.platform === 'win32';
    if (!isWindows && /no LISTENING rows/.test(msg)) {
        ok(true, 'guard refuses to report an all-down host from an unparseable sweep');
        console.log('       (ran on ' + process.platform + '; run on Windows for the live sweep)');
        console.log('');
        console.log(fails === 0 ? 'ALL CHECKS PASSED' : fails + ' CHECK(S) FAILED');
        process.exit(fails === 0 ? 0 : 1);
    }
    console.error('scan threw: ' + msg);
    process.exit(1);
});

// time: real 2026-12-16T04:04:06.036Z  |  warped 2026-12-16T04:04:30.445Z (+00:00:16.194)  |  5.0x  |  saved 16.194s  |  real 00:00:08.096  |  modelled 00:00:24.290  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
