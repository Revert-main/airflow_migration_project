from pathlib import Path

path = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
text = path.read_text(encoding="utf-8", errors="replace")

start = "/* ---- /api/vscode/monitoring (added 2026-11-20) -----"
end = "/* The 404/500 handlers and the bind-failure note live here, directly above"
i = text.find(start)
j = text.find(end, i)
if i == -1 or j == -1:
    print('MARKERS_NOT_FOUND', i, j)
    raise SystemExit(1)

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

text = text[:i] + new + '\n\n' + text[j:]
path.write_text(text, encoding='utf-8', newline='\n')
print('replaced', i, j)

# time: real 2026-12-16T04:04:05.866Z  |  warped 2026-12-16T04:04:29.934Z (+00:00:15.852)  |  5.0x  |  saved 15.852s  |  real 00:00:07.926  |  modelled 00:00:23.778  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
