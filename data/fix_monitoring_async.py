from pathlib import Path

path = Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
text = path.read_text(encoding="utf-8", errors="replace")

# --- 1. insert the cache + async runner just above the route ---
anchor = "app.get('/api/vscode/monitoring', fileAuth, async (req, res) => {"
i = text.find(anchor)
if i == -1:
    print("ANCHOR_NOT_FOUND")
    raise SystemExit(1)

prelude = '''/* GS pipeline check: async and cached.
   Measured 2026-11-20: the first version of this route called execFileSync on
   pwsh, which parks the whole event loop for up to 20s per call -- and the
   VSCode panel calls this route every 30s. The portal then answered /tools/health
   in the gaps while /vscode, /localhtml and /api/vscode/* all timed out. The
   file already carries this warning at the /api/localhost/run route ("async
   spawn -- spawnSync would block :80 and deadlock child HTTP probes"), so the
   rule is: one check in flight at a time, everyone else reads the cache. */
let GS_MON_CACHE = { at: 0, running: false, last_run: 'pending', exit: null, script: null };
function gsMonRun(gsScript) {
    if (GS_MON_CACHE.running) return;
    GS_MON_CACHE.running = true;
    execFile('pwsh', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', gsScript, '-Mode', 'check', '-Quiet'],
        { timeout: 20000, windowsHide: true }, (err) => {
            GS_MON_CACHE = {
                at: Date.now(),
                running: false,
                last_run: err ? 'error' : 'success',
                exit: err ? (err && err.code != null ? err.code : 1) : 0,
                script: gsScript
            };
        });
}
'''

# --- 2. replace the blocking gs block inside the handler ---
old_gs_start = "        // GS pipeline: prefer project root script, fall back to dags/"
old_gs_end = "        // PS probe: latest result from deploy_out/ps_runs"
a = text.find(old_gs_start)
b = text.find(old_gs_end, a)
if a == -1 or b == -1:
    print("GS_BLOCK_NOT_FOUND", a, b)
    raise SystemExit(1)

new_gs = '''        // GS pipeline: prefer project root script, fall back to dags/
        const gsCandidates = [
            pathMod.join(PROJECT_ROOT_MON, 'gs_pipeline.ps1'),
            pathMod.join(PROJECT_ROOT_MON, 'dags', 'gs_pipeline.ps1'),
        ];
        const gsScript = gsCandidates.find((p) => { try { return fsMod.existsSync(p); } catch (e) { return false; } }) || null;
        if (gsScript) {
            GS_MON_CACHE.script = gsScript;
            const stale = (Date.now() - (GS_MON_CACHE.at || 0)) > 30000;
            if (stale && !GS_MON_CACHE.running) gsMonRun(gsScript);
        }
        const gsResult = {
            last_run: GS_MON_CACHE.last_run,
            exit: GS_MON_CACHE.exit,
            script: GS_MON_CACHE.script,
            fresh_ms: GS_MON_CACHE.at ? (Date.now() - GS_MON_CACHE.at) : null,
            running: GS_MON_CACHE.running
        };

'''

text = text[:i] + prelude + text[i:]
# indices shifted by len(prelude)
a = text.find(old_gs_start, i)
b = text.find(old_gs_end, a)
text = text[:a] + new_gs + text[b:]

path.write_text(text, encoding="utf-8", newline="\n")
print("patched")

# time: real 2026-12-16T04:04:05.784Z  |  warped 2026-12-16T04:04:29.688Z (+00:00:15.688)  |  5.0x  |  saved 15.688s  |  real 00:00:07.844  |  modelled 00:00:23.532  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
