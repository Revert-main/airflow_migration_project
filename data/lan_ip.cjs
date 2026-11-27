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
     interface IP; netsh supplies the numeric index that callers display. */
  let iface = '';
  for (const [name, addrs] of Object.entries(os.networkInterfaces())) {
    if ((addrs || []).some((a) => a.family === 'IPv4' && a.address === best.ip)) {
      iface = name;
      break;
    }
  }
  let index = 0;
  try {
    for (const line of run('netsh.exe', ['interface', 'ipv4', 'show', 'interfaces'], 4000).split(/\r?\n/)) {
      const m = line.match(/^\s*(\d+)\s+\d+\s+\d+\s+\S+\s+(.+?)\s*$/);
      if (m && m[2] === iface) { index = Number(m[1]); break; }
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

module.exports = { current, refresh, url, CACHE_MS };
