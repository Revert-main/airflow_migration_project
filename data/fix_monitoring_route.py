from pathlib import Path

path = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
text = path.read_text(encoding="utf-8", errors="replace")

old = r'''/* ---- /api/vscode/monitoring (added 2026-11-20) -----
 * GET  /api/vscode/monitoring — system monitoring data for VSCode panel.
 * LAN callers pass via isLanChecker in fileAuth; no web token required on LAN.
 * Returns JSON: system (mem/CPU/drives), services (portal/whatisthis/mode-chat/infinity-api),
 * gs_pipeline check, mode-chat check, ps_probe check, timestamp.
 */
app.get('/api/vscode/monitoring', fileAuth, (req, res) => {
    try {
        const os = require('os');
        const fs = require('fs');
        const http = require('http');
        const { exec } = require('child_process');

        // System info
        const totalMem = os.totalmem();
        const freeMem = os.freemem();
        const memUsage = Math.round((1 - freeMem / totalMem) * 100);

        // Drives status
        const drives = ['C', 'D', 'E', 'F'];
        const driveStatus = [];
        for (const d of drives) {
            const p = d + ':\\\\';
            if (!fs.existsSync(p)) {
                driveStatus.push({ drive: d, free: 'N/A', total: 'N/A', usage: 'N/A' });
                continue;
            }
            const s = fs.statSync(p);
            const freeGB = Math.round(s.free / 1024 / 1024 / 1024);
            const totalGB = Math.round(s.size / 1024 / 1024 / 1024) || 1;
            const usage = Math.round((1 - s.free / s.size) * 100);
            driveStatus.push({ drive: d, free: freeGB + ' GB', total: totalGB + ' GB', usage: usage + '%' });
        }

        // Service health probes
        const checkService = (port, path) => {
            return new Promise(resolve => {
                const req = http.request({ hostname: '127.0.0.1', port, path, timeout: 5000 }, (res) => {
                    let data = '';
                    res.on('data', chunk => data += chunk);
                    res.on('end', () => {
                        resolve({ status: res.statusCode, healthy: res.statusCode === 200 });
                    });
                });
                req.on('error', () => resolve({ status: 'unreachable', healthy: false }));
                req.end();
            });
        };

        const checkPortal = checkService(80, '/tools/health');
        const checkWhatIsThis = checkService(8788, '/assistant');
        const checkModeChat = checkService(8022, '/api/status');
        const checkInfinityApi = checkService(5000, '/status');

        // GS pipeline check (run ps1 script)
        const gsResult = { last_run: 'pending', exit: null };
        try {
            const gsScript = 'F:\\Users\\User\\airflow_migration_project\\dags\\gs_pipeline.ps1';
            if (fs.existsSync(gsScript)) {
                const { exec } = require('child_process');
                exec('pwsh -NoProfile -File \\"' + gsScript + '\\" -Mode check', { timeout: 30000 }, (err, stdout, stderr) => {
                    gsResult.last_run = err ? 'error' : 'success';
                    gsResult.exit = err ? err.code : 0;
                });
            }
        } catch(e) { /* keep default pending */ }

        // Mode-chat health (probe only)
        const modeChatHealth = checkService(8022, '/api/status');

        // PS probe check (read last result from deploy_out/ps_runs)
        const psProbeResult = { last_run: 'pending' };

        res.json({
            ok: true,
            system: {
                mem_percent: memUsage,
                drives: driveStatus,
                hostname: os.hostname()
            },
            services: {
                portal: checkPortal,
                whatisthis: checkWhatIsThis,
                mode_chat: checkModeChat,
                infinity_api: checkInfinityApi
            },
            gs_pipeline: gsResult,
            mode_chat: modeChatHealth,
            ps_probe: psProbeResult,
            timestamp: new Date().toISOString()
        });
    } catch(e) {
        res.status(500).json({ ok: false, error: e.message });
    }
});
'''

new = r'''/* ---- /api/vscode/monitoring (added 2026-11-20, fixed 2026-11-20) -----
 * GET  /api/vscode/monitoring — system monitoring data for VSCode panel.
 * LAN callers pass via isLanChecker in fileAuth; no web token required on LAN.
 * Returns JSON: system (mem/CPU/drives), services, gs_pipeline, mode_chat, ps_probe.
 */
app.get('/api/vscode/monitoring', fileAuth, async (req, res) => {
    const fsMod = require('fs');
    const osMod = require('os');
    const httpMod = require('http');
    const pathMod = require('path');
    const { execFileSync } = require('child_process');
    const PROJECT_ROOT_MON = 'F:\\Users\\User\\airflow_migration_project';
    try {
        const totalMem = osMod.totalmem();
        const freeMem = osMod.freemem();
        const memUsage = totalMem > 0 ? Math.round((1 - freeMem / totalMem) * 100) : 0;

        const driveStatus = [];
        for (const d of ['C', 'D', 'E', 'F']) {
            const root = d + ':\\';
            try {
                if (typeof fsMod.statfsSync === 'function') {
                    const s = fsMod.statfsSync(root);
                    const total = Number(s.blocks) * Number(s.bsize);
                    const free = Number(s.bavail != null ? s.bavail : s.bfree) * Number(s.bsize);
                    if (total > 0) {
                        const usedPct = Math.round((1 - free / total) * 100);
                        driveStatus.push({
                            drive: d,
                            free: Math.round(free / 1073741824) + ' GB',
                            total: Math.round(total / 1073741824) + ' GB',
                            usage: usedPct + '%'
                        });
                        continue;
                    }
                }
            } catch (e) { /* fall through */ }
            try {
                if (fsMod.existsSync(root)) driveStatus.push({ drive: d, free: 'N/A', total: 'N/A', usage: 'N/A' });
            } catch (e2) { /* skip missing drive */ }
        }

        const checkService = (port, urlPath, timeoutMs) => new Promise((resolve) => {
            const r = httpMod.request({ hostname: '127.0.0.1', port, path: urlPath, method: 'GET', timeout: timeoutMs || 4000 }, (resp) => {
                resp.resume();
                resolve({ status: resp.statusCode, healthy: resp.statusCode >= 200 && resp.statusCode < 400, up: resp.statusCode >= 200 && resp.statusCode < 500 });
            });
            r.on('timeout', () => { try { r.destroy(); } catch (e) {} resolve({ status: 'timeout', healthy: false, up: false }); });
            r.on('error', (e) => resolve({ status: 'unreachable', healthy: false, up: false, error: String(e && e.code || e && e.message || e) }));
            r.end();
        });

        const [portal, whatisthis, modeChatSvc, infinityApi] = await Promise.all([
            checkService(80, '/tools/health', 5000),
            checkService(8788, '/assistant', 5000),
            checkService(8022, '/api/status', 5000),
            checkService(5000, '/status', 5000),
        ]);

        // GS pipeline: prefer project root script, fall back to dags/
        const gsCandidates = [
            pathMod.join(PROJECT_ROOT_MON, 'gs_pipeline.ps1'),
            pathMod.join(PROJECT_ROOT_MON, 'dags', 'gs_pipeline.ps1'),
        ];
        let gsResult = { last_run: 'missing', exit: null, script: null };
        const gsScript = gsCandidates.find((p) => { try { return fsMod.existsSync(p); } catch (e) { return false; } }) || null;
        if (gsScript) {
            gsResult.script = gsScript;
            try {
                execFileSync('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', gsScript, '-Mode', 'check', '-Quiet'], {
                    timeout: 20000, windowsHide: true, stdio: 'ignore'
                });
                gsResult.last_run = 'success';
                gsResult.exit = 0;
            } catch (e) {
                gsResult.last_run = 'error';
                gsResult.exit = (e && e.status != null) ? e.status : 1;
            }
        }

        // PS probe: latest result from deploy_out/ps_runs
        let psProbeResult = { last_run: 'pending', latest: null };
        try {
            const runsDir = pathMod.join(PROJECT_ROOT_MON, 'deploy_out', 'ps_runs');
            if (fsMod.existsSync(runsDir)) {
                const dirs = fsMod.readdirSync(runsDir, { withFileTypes: true })
                    .filter((d) => d.isDirectory()).map((d) => d.name).sort().reverse();
                if (dirs.length > 0) {
                    const latestDir = pathMod.join(runsDir, dirs[0]);
                    let reportFile = null;
                    const files = fsMod.readdirSync(latestDir).filter((f) => f.endsWith('.json'));
                    reportFile = files.sort().reverse()[0] || null;
                    psProbeResult.latest = dirs[0];
                    psProbeResult.report = reportFile ? pathMod.join(latestDir, reportFile) : latestDir;
                    psProbeResult.last_run = 'success';
                }
            }
        } catch (e) { psProbeResult.error = String(e && e.message || e); }

        const vscodeStatus = { loop_up: false, public_up: false };
        try {
            const loop = await checkService(8090, '/', 2500);
            const pub = await checkService(8095, '/', 2500);
            vscodeStatus.loop_up = !!loop.up;
            vscodeStatus.public_up = !!pub.up;
            vscodeStatus.loop_status = loop.status;
            vscodeStatus.public_status = pub.status;
        } catch (e) { /* keep defaults */ }

        res.json({
            ok: true,
            system: {
                hostname: osMod.hostname(),
                mem_percent: memUsage,
                mem_free_gb: Math.round(freeMem / 1073741824 * 10) / 10,
                mem_total_gb: Math.round(totalMem / 1073741824 * 10) / 10,
                cpu_count: (osMod.cpus() || []).length,
                drives: driveStatus
            },
            services: {
                portal,
                whatisthis,
                mode_chat: modeChatSvc,
                infinity_api: infinityApi
            },
            vscode: vscodeStatus,
            gs_pipeline: gsResult,
            mode_chat: modeChatSvc,
            ps_probe: psProbeResult,
            timestamp: new Date().toISOString()
        });
    } catch (e) {
        res.status(500).json({ ok: false, error: String(e && e.message || e), stack: String(e && e.stack || '').slice(0, 400) });
    }
});
'''

if old not in text:
    print('NOT_FOUND')
    raise SystemExit(1)
text = text.replace(old, new)
path.write_text(text, encoding="utf-8", newline="\n")
print('replaced')

# time: real 2026-12-16T04:04:05.847Z  |  warped 2026-12-16T04:04:29.876Z (+00:00:15.814)  |  5.0x  |  saved 15.814s  |  real 00:00:07.907  |  modelled 00:00:23.721  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
