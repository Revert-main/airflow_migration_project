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

const CACHE_MS = 10000;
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

let cache = null;

function measure() {
  try {
    const out = execFileSync('powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', PS],
      { encoding: 'ascii', timeout: 6000, windowsHide: true, stdio: ['ignore', 'pipe', 'ignore'] });
    const parts = String(out || '').trim().split('|');
    if (parts.length < 4 || !/^\d+\.\d+\.\d+\.\d+$/.test(parts[0])) return null;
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
