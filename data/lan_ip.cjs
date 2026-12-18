'use strict';

/* Current LAN IPv4 of this machine, measured at call time from the operating
   system default route - never from a hardcoded address or a saved snapshot.

   Measurement 2026-11-26: AGENTS.md and the knowledge base still say
   `192.168.1.10` is static, but the live default route is Wi-Fi via
   `192.168.1.1` with host address `192.168.1.71`. Links and health checks that
   used the stale literal pointed at another device (see the nip.io incident
   in server.cjs). This module is the single source used by routes and notes.

   Bounded and safe: one short-lived PowerShell child process, a small cache
   with TTL, no network request, no UNC, no secrets. A failure returns null so
   callers can decide to omit the address rather than invent one. */

const { execFileSync } = require('child_process');
const os = require('os');

const CACHE_MS = 10000;
const IPV4 = /^\d+\.\d+\.\d+\.\d+$/;

/* Measured 2026-11-28 on this host: `powershell.exe -Command Get-NetRoute...`
   took 8.9-9.5 s while `route.exe print` took 169 ms and `netsh` 226 ms. The
   old 6000 ms child timeout therefore returned null under load, and callers
   that need an IP (OAuth consent domains, the LAN sweep) broke intermittently.
   Keep the PowerShell query only as a fallback, with a timeout that actually
   covers the measured worst case. */
const PS = [
  "$route = Get-NetRoute -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue |",
  "  Sort-Object RouteMetric, InterfaceMetric | Select-Object -First 1;",
  'if ($route) {',
  '  $addr = Get-NetIPAddress -AddressFamily IPv4 -InterfaceIndex $route.InterfaceIndex',
  "    -ErrorAction SilentlyContinue | Where-Object { $_.IPAddress -notmatch '^169\\.254\\.' } | Select-Object -First 1;",
  '  if ($addr) {',
  '    [Console]::WriteLine($addr.IPAddress + "|" + $addr.InterfaceAlias + "|" +',
  '      $route.NextHop + "|" + $route.InterfaceIndex)',
  '  }',
  '}'
].join(' ');

function run(file, args, timeout) {
  const out = execFileSync(file, args, {
    encoding: 'ascii', timeout, windowsHide: true,
    stdio: ['ignore', 'pipe', 'ignore']
  });
  return String(out || '');
}

function fastMeasure() {
  /* route.exe columns: Destination Netmask Gateway Interface Metric. Only a
     row with destination+netmask 0.0.0.0 and a real gateway is a default
     route; pick the lowest metric, matching Get-NetRoute's sort. */
  const text = run('route.exe', ['print', '0.0.0.0'], 4000);
  let best = null;
  for (const line of text.split(/\r?\n/)) {
    const p = line.trim().split(/\s+/);
    if (p.length < 5 || p[0] !== '0.0.0.0' || p[1] !== '0.0.0.0') continue;
    if (!IPV4.test(p[2]) || p[2] === '0.0.0.0' || !IPV4.test(p[3])) continue;
    const metric = Number(p[4]);
    if (!Number.isFinite(metric)) continue;
    if (!best || metric < best.metric) best = { gateway: p[2], ip: p[3], metric };
  }
  if (!best) return null;

  /* os.networkInterfaces() is in-process and gives the friendly name for the
     interface IP; netsh supplies the numeric index that callers display.

     Measured 2026-12-04: when this module runs from a node inside WSL, that
     name is the WSL-side adapter (`enP63510p0s0`) while route.exe/netsh are
     Windows binaries reporting the Windows name (`Wi-Fi`) for the same address
     - the name never matched, index stayed 0 and fastMeasure returned null on
     mirrored networking. Ask Windows which interface owns the IP instead of
     trusting the local name, so one binary world answers the whole question. */
  let iface = '';
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if ((addrs || []).some((a) => a.family === 'IPv4' && a.address === best.ip)) {
      iface = name;
      break;
    }
  }
  let index = 0;
  try {
    const ifaces = run('netsh.exe', ['interface', 'ipv4', 'show', 'interfaces'], 4000);
    const matchIdx = (name) => {
      for (const line of ifaces.split(/\r?\n/)) {
        const m = line.match(/^\s*(\d+)\s+\d+\s+\d+\s+\S+\s+(.+?)\s*$/);
        if (m && m[2] === name) return Number(m[1]);
      }
      return 0;
    };
    index = matchIdx(iface);
    if (!index) {
      /* The local name is foreign (WSL node) - find the Windows-side interface
         that holds best.ip and use its name for the index lookup. */
      let winName = '';
      let current = '';
      for (const line of run('netsh.exe', ['interface', 'ipv4', 'show', 'addresses'], 4000).split(/\r?\n/)) {
        const hdr = line.match(/Configuration for interface "(.+?)"/);
        if (hdr) { current = hdr[1]; continue; }
        if (current && line.includes(best.ip)) { winName = current; break; }
      }
      if (winName) { iface = winName; index = matchIdx(winName); }
    }
  } catch (e) { /* index is filled by the fallback below when netsh is missing */ }
  if (!index) return null;
  return {
    ip: best.ip, interface: iface, gateway: best.gateway,
    interfaceIndex: index, measuredAt: new Date().toISOString(),
    source: 'default route (route.exe + netsh)'
  };
}

let cache = null;

function measure() {
  try {
    const value = fastMeasure();
    if (value) return value;
  } catch (e) { /* fall through to the slower, original measurement */ }
  try {
    const out = run('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', PS], 20000);
    const parts = out.trim().split('|');
    if (parts.length < 4 || !IPV4.test(parts[0])) return null;
    return {
      ip: parts[0], interface: parts[1], gateway: parts[2],
      interfaceIndex: Number(parts[3]), measuredAt: new Date().toISOString(),
      source: 'default route (Get-NetRoute + Get-NetIPAddress)'
    };
  } catch (e) {
    return null;
  }
}

function current(force) {
  if (!force && cache && (Date.now() - cache.at) < CACHE_MS) return cache.value;
  const value = measure();
  cache = { at: Date.now(), value };
  return value;
}

function refresh() { return current(true); }

function url(port, force) {
  const v = current(force);
  return v ? 'http://' + v.ip + (port ? ':' + port : '') : null;
}

/* IPv6 of this machine, same philosophy as current(): measured from the OS at
   call time, never hardcoded. os.networkInterfaces() is in-process (no child
   process), so there is no slow path to avoid; the cache exists only because
   the /ipmap page and /api/system/lan-ip render it on every load.

   Preference: global unicast (2000::/3) > ULA (fc00::/7). Link-local fe80::
   is reported separately instead of promoted: a fe80 address only works with
   its zone id (%iface) on the same link, so presenting it as THE address would
   repeat the stale-literal mistake this module exists to prevent. ip is null
   when the host has no global/ULA address (measured 2026-12-12 on this box:
   link-local only - Windows had no routable IPv6 on any adapter). */
function measure6() {
  let global = null;
  let ula = null;
  const linkLocal = [];
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    for (const a of addrs || []) {
      const fam = String(a.family);
      if (fam !== 'IPv6' && fam !== '6') continue;
      if (a.internal) continue;
      const ip = String(a.address || '').split('%')[0];
      if (ip.indexOf(':') < 0) continue;
      if (/^fe80:/i.test(ip)) { linkLocal.push({ ip: ip, interface: name }); continue; }
      if (/^f[cd]/i.test(ip)) { if (!ula) ula = { ip: ip, interface: name }; continue; }
      if (/^[2-9a-f]/i.test(ip)) { if (!global) global = { ip: ip, interface: name }; }
    }
  }
  const pick = global || ula;
  return {
    ip: pick ? pick.ip : null,
    interface: pick ? pick.interface : '',
    scope: global ? 'global' : (ula ? 'ula' : null),
    linkLocal: linkLocal,
    measuredAt: new Date().toISOString(),
    source: 'os.networkInterfaces()'
  };
}

let cache6 = null;

function current6(force) {
  if (!force && cache6 && (Date.now() - cache6.at) < CACHE_MS) return cache6.value;
  let value = null;
  try { value = measure6(); } catch (e) { value = null; }
  cache6 = { at: Date.now(), value: value };
  return value;
}

function refresh6() { return current6(true); }

module.exports = { current, refresh, url, current6, refresh6, CACHE_MS };

// time: real 2026-12-16T04:04:05.968Z  |  warped 2026-12-16T04:04:30.239Z (+00:00:16.055)  |  5.0x  |  saved 16.055s  |  real 00:00:08.028  |  modelled 00:00:24.083  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
