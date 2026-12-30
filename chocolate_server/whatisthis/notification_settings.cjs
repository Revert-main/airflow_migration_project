'use strict';
/* /assistant/setting/nofication - real data, no placeholders.
   Reads live gateway health from 4097/4098/4091 and the real notification
   snapshot on disk. Registered from whatisthis/index.cjs before the generic
   /assistant/:panel handler (Express matches in registration order).
   2026-12-28: 4096 (old opencode gateway) dropped -- retired, permanently
   down, and replaced by the e2e merge door 4098. */
const http = require('http');
const path = require('path');
const fs = require('fs');

const PORTS = [4097, 4098, 4091];
const DEFAULTS = { ports: PORTS.slice(), channels: ['shared', 'log', 'stdout'], threshold: 'warn' };

function register(app, o) {
  const fileAuth = o.fileAuth;
  const pagesDir = o.pagesDir;
  const projectRoot = o.projectRoot || path.resolve(pagesDir, '..');
  const settingsPath = path.join(projectRoot, 'data', 'assistant_notification_settings.json');
  const snapPaths = [
    path.join(pagesDir, 'whatisthis', 'snap', 'notifications.json'),
    path.join(pagesDir, 'whatisthis', 'snap', 'backup-20261022-144237', 'notifications.json')
  ];

  function loadSettings() {
    try {
      const saved = JSON.parse(fs.readFileSync(settingsPath, 'utf8'));
      return {
        ports: Array.isArray(saved.ports) ? saved.ports.filter(p => PORTS.indexOf(Number(p)) >= 0).map(Number) : DEFAULTS.ports.slice(),
        channels: Array.isArray(saved.channels) ? saved.channels.filter(c => typeof c === 'string') : DEFAULTS.channels.slice(),
        threshold: typeof saved.threshold === 'string' ? saved.threshold : DEFAULTS.threshold
      };
    } catch (e) { return Object.assign({}, DEFAULTS); }
  }

  function probe(port) {
    return new Promise(function (resolve) {
      const started = Date.now();
      const req = http.get({ host: '127.0.0.1', port: port, path: '/', timeout: 3500 }, function (res) {
        res.resume();
        resolve({ port: port, ok: res.statusCode >= 200 && res.statusCode < 400,
                  status: res.statusCode, ms: Date.now() - started });
      });
      req.on('timeout', function () { req.destroy(); });
      req.on('error', function (e) {
        resolve({ port: port, ok: false, error: e.code || e.message, ms: Date.now() - started });
      });
    });
  }

  function snapshot() {
    for (const p of snapPaths) {
      try {
        const j = JSON.parse(fs.readFileSync(p, 'utf8'));
        const groups = Array.isArray(j.groups) ? j.groups : [];
        return {
          source: path.relative(projectRoot, p).replace(/\\/g, '/'),
          generated: j.generated || null,
          totalChecks: groups.reduce(function (n, g) { return n + (Array.isArray(g.checks) ? g.checks.length : 0); }, 0),
          groups: groups.map(function (g) {
            return { machine: g.machine, verdict: g.verdict, response: g.response,
                     count: g.count || (Array.isArray(g.checks) ? g.checks.length : 0),
                     checks: (Array.isArray(g.checks) ? g.checks : []).slice(0, 5).map(function (c) {
                       return { name: c.name, severity: c.severity, ok: c.ok };
                     }) };
          })
        };
      } catch (e) { /* locked or missing: try the next real snapshot */ }
    }
    return { source: null, error: 'no readable notifications snapshot' };
  }

  app.get('/assistant/setting/nofication/data', fileAuth, async function (req, res) {
    const gateways = await Promise.all(PORTS.map(probe));
    res.json({ generated: new Date().toISOString(), host: '127.0.0.1', gateways: gateways,
               notifications: snapshot(), settings: loadSettings() });
  });

  app.post('/assistant/setting/nofication/data', fileAuth, function (req, res) {
    const body = (req.body && typeof req.body === 'object') ? req.body : {};
    const saved = {
      ports: Array.isArray(body.ports) ? body.ports.map(Number).filter(p => PORTS.indexOf(p) >= 0) : DEFAULTS.ports.slice(),
      channels: Array.isArray(body.channels) ? body.channels.filter(c => typeof c === 'string') : DEFAULTS.channels.slice(),
      threshold: ['info', 'warn', 'critical'].indexOf(body.threshold) >= 0 ? body.threshold : DEFAULTS.threshold
    };
    try {
      fs.mkdirSync(path.dirname(settingsPath), { recursive: true });
      fs.writeFileSync(settingsPath, JSON.stringify(saved, null, 2) + '\n', 'utf8');
      res.json({ ok: true, settings: saved, file: path.relative(projectRoot, settingsPath).replace(/\\/g, '/') });
    } catch (e) {
      res.status(500).json({ ok: false, error: e.message });
    }
  });

  app.get('/assistant/setting/nofication', fileAuth, function (req, res) {
    res.sendFile(path.join(pagesDir, 'assistant_notification_settings.html'));
  });
}

module.exports = { register: register, PORTS: PORTS };

// time: real 2026-12-26T13:03:20.068Z  |  warped 2026-12-26T13:03:20.487Z (+00:00:00.239)  |  5.0x  |  saved 0.239s  |  real 00:00:00.120  |  modelled 00:00:00.359  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
