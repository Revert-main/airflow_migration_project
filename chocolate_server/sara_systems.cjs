'use strict';

/* Sara Modal systems registry. Every entry is backed by a real file that was
   measured on this box (2026-11-26), not a description. probe() reads live
   state; repair() only runs a fixed, per-id whitelist command through execFile
   with a timeout -- never an arbitrary string from the caller. Secrets are
   neither stored here nor echoed from a child process (see scrub()). */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const PY = path.join(ROOT, '.venv', 'Scripts', 'python.exe');

/* ---- dll: what the "Native DLL / Python ext" system actually needs --------
   The old entry listed build_dll.py plus a directory that has nothing to do
   with the build, so probe() answered present:true while two things were
   silently false: MigrationCore.exe had never been produced, and this box has
   no C toolchain at all (measured 2026-12-13: no vswhere, no cl.exe, no
   Windows Kits\10\Include, no gcc -- while Python 3.14 makes build_dll.py
   select --msvc=latest, so the MinGW fallback is never even reached). A system
   that cannot do its job must not report present, so the toolchain joins the
   evidence chain as a prerequisite rather than being implied by a .py file
   that merely exists. */
function hasNuitka() {
    try {
        return fs.readdirSync(path.join(ROOT, '.venv', 'Lib', 'site-packages'))
            .some(n => /^nuitka[-.].*dist-info$/i.test(n) || /^nuitka$/i.test(n));
    } catch (e) { return false; }
}

function cCompiler() {
    /* Cheap, synchronous, no child process: probe() runs on every
       /api/sara/systems request, so spawning vswhere there would stall the
       route. Directory and PATH presence is enough to say "absent" honestly. */
    /* The MSVC tools dir itself, not just the Visual Studio folder: a
       BuildTools install creates the folder tree before any workload lands,
       so folder-only presence would go green for a shell with no compiler. */
    const candidates = [
        path.join(ROOT, '.venv', 'Scripts', 'cl.exe'),
        'C:\\Program Files (x86)\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Tools\\MSVC',
        'C:\\Program Files\\Microsoft Visual Studio\\2022\\BuildTools\\VC\\Tools\\MSVC',
        'C:\\Program Files\\Microsoft Visual Studio\\2022\\Community\\VC\\Tools\\MSVC',
        'C:\\Program Files\\Microsoft Visual Studio\\2022\\Professional\\VC\\Tools\\MSVC',
        'C:\\Program Files\\Microsoft Visual Studio\\2022\\Enterprise\\VC\\Tools\\MSVC',
        'C:\\Program Files (x86)\\Windows Kits\\10\\Include'
    ];
    for (const c of candidates) { try { if (fs.existsSync(c)) return c; } catch (e) { /* keep looking */ } }
    const onPath = String(process.env.PATH || '').split(';')
        .filter(Boolean)
        .map(d => path.join(d, 'cl.exe'));
    for (const p of onPath) { try { if (fs.existsSync(p)) return p; } catch (e) { /* keep looking */ } }
    return null;
}

function dllToolchain() {
    const nuitka = hasNuitka();
    const compiler = cCompiler();
    return {
        nuitka: nuitka,
        c_compiler: !!compiler,
        compiler_path: compiler,
        /* build_dll.py picks --msvc=latest on Python >= 3.13, so a MinGW-only
           install would not be enough even if one were present. */
        selector: 'build_dll.py uses --msvc=latest (python >= 3.13)',
        buildable: nuitka && !!compiler,
        blocker: nuitka && compiler ? null
            : (!nuitka ? 'nuitka is not installed in the project venv'
                : 'no C toolchain: no MSVC, no Windows SDK, no MinGW on this box')
    };
}

function dllBuildState() {
    const out = path.join(ROOT, 'MigrationCore.exe');
    let artifact = null;
    try {
        const st = fs.statSync(out);
        artifact = { present: true, size: st.size, mtime: st.mtime.toISOString() };
    } catch (e) { artifact = { present: false, error: e.code || e.message }; }
    const tc = dllToolchain();
    return {
        target: 'nexus_core.py',
        artifact: 'MigrationCore.exe',
        built: artifact.present,
        artifact_info: artifact,
        toolchain: tc,
        /* "present" now means the whole chain is there; "built" is reported
           separately so a green system is never mistaken for a produced one. */
        status: !tc.buildable ? 'blocked: ' + tc.blocker
            : (artifact.present ? 'built' : 'built never attempted / output absent'),
        how: 'POST /api/sara/repair {id:"dll", run:false} prints the build command; run:true executes it once a C toolchain is installed'
    };
}

const REGISTRY = [
    { id: 'iso', label: 'ISO 9660 image', scope: 'windows+mint', files: ['data/build_iso.ps1', 'data/iso9660.cjs'],
      repair: 'Rebuild the payload image with data/build_iso.ps1; Joliet escape lives at decimal 88, not 0x88.',
      cmd: null },
    { id: 'dll', label: 'Native DLL / Python ext', scope: 'windows',
      files: ['build_dll.py', 'nexus_core.py', 'mep_logic_engine.py'],
      prereqs: [() => {
          const tc = dllToolchain();
          return { file: 'C toolchain (nuitka + MSVC/Windows SDK)', present: tc.buildable,
                   detail: tc.buildable ? 'nuitka and a C compiler both found' : tc.blocker };
      }],
      state: dllBuildState,
      repair: 'build_dll.py compiles nexus_core.py to MigrationCore.exe with Nuitka (--msvc=latest) in the project venv. If the toolchain prerequisite above is missing, install the Visual Studio Build Tools C++ workload (MSVC + Windows SDK) first -- nothing automated can install a compiler. POST /api/sara/repair {id:"dll", run:false} prints the fixed build command; run:true executes it (Nuitka + MSVC takes minutes, hence the long timeout).',
      cmd: 'dll-build' },
    { id: 'dev', label: 'Developer toolchain', scope: 'windows+mint', files: ['data/cd_airflow.cjs', 'start_all.ps1'],
      repair: 'All tests go through cd_airflow time warp; use start_all.ps1 -Status before changing services.', cmd: null },
    { id: 'pyc', label: 'Python bytecode', scope: 'windows+mint', files: ['pyc_loader.py', 'pyc_report.txt'],
      repair: 'Recompile with the project venv Python; pyc_loader.py maps a .pyc back to its source.', cmd: null },
    { id: 'gcs', label: 'Google Cloud Storage', scope: 'windows', files: ['gcs_activate.ps1', 'gcs_sa_probe.ps1', 'gcs_watch.ps1'],
      repair: 'GCS deploy is retired (billing off); local deploy target is E:\\gs\\deploy_out.', cmd: null },
    { id: 'gs', label: 'GS pipeline', scope: 'windows', files: ['gs_pipeline.ps1', 'data/gs_pipeline_state.json', 'data/gs_pipeline.log'],
      repair: 'Run the pipeline in check mode first; state file records preflight blockers.', cmd: 'gs-check' },
    { id: 'deployes', label: 'Deployment scripts', scope: 'windows+mint', files: ['deploy_local.ps1', 'deploy_to_gs.ps1', 'data/deploy_installed.ps1'],
      repair: 'deploy_local.ps1 for the project; data/deploy_installed.ps1 needs elevation.', cmd: null },
    { id: 'ms', label: 'MSI / Microsoft packaging', scope: 'windows', files: ['data/build_iso.ps1', 'deploy_local.ps1'],
      repair: 'The install payload is the ISO plus Node; no separate MSI build is present on this box.', cmd: null },
    { id: 'md5', label: 'MD5 checksum', scope: 'windows+mint', files: [], hash: 'md5', repair: 'Compute with the hash route; MD5 is identification only, never integrity proof.', cmd: null },
    { id: 'sha1', label: 'SHA-1 checksum', scope: 'windows+mint', files: [], hash: 'sha1', repair: 'Compute with the hash route.', cmd: null },
    { id: 'sha2', label: 'SHA-2 family', scope: 'windows+mint', files: [], hash: 'sha512', repair: 'sha512 is used for the SHA-2 family; sha256 is exposed separately.', cmd: null },
    { id: 'sha256', label: 'SHA-256 checksum', scope: 'windows+mint', files: [], hash: 'sha256', repair: 'Compute with the hash route; this is the algorithm used for deployed-file verification.', cmd: null },
    { id: 'localhost_map', label: 'Two-side localhost map', scope: 'windows+wsl+mint', files: ['data/server_map.json', 'data/server_map_refresh.py', 'LOCALHOST_MAP.md'],
      repair: 'Refresh live PID/port state on both sides with data/server_map_refresh.py.', cmd: 'refresh-map' },
    { id: 'drive_find', label: 'Data-drive inventory + find', scope: 'windows',
      files: ['data/drive_find.cjs', 'DRIVE_MAP_PLAN.md'],
      repair: 'Index home is K:\\drive_index (env DRIVE_FIND_INDEX overrides; never C: -- ENOSPC at 0.2 GB free, 2026-12-21). Rescan: node data/drive_find.cjs scan --force. Search: find / tree / status. Noise dirs skipped unless --include-noise (J: alone has 3.96M opencode cache files under .local). Allocation decisions live in DRIVE_MAP_PLAN.md section 1.',
      cmd: 'drive-status' },
    { id: 'plan', label: 'Migration plan', scope: 'windows', files: ['MIGRATION_PLAN.md', 'RUNBOOK.md', '../whatisthis-knowledge/30-knowledge/next-steps.md'],
      repair: 'Read the plan route; tasks are checkbox items with TASK- ids.', cmd: null },
    { id: 'vscode', label: 'VS Code workbench', scope: 'windows', files: ['pages/vscode.html', 'chocolate_server/vscode_page_8095_proxy.cjs'],
      repair: 'code-server :8090 flaps 1-3 min during a systemd --user restart; it recovers on its own.', cmd: null },

    /* ---- runtime stack (owner order 2026-12-23): WSL generations, SMB on both
       sides, the distros themselves. Every path below was measured on this box.
       The \\wsl.localhost\... evidence reads through the Plan9 server, so those
       entries answer present:false while the distro is stopped -- honest live
       state, not a broken registry (wake with: wsl -d Ubuntu-26.04 -- sleep 1). */
    { id: 'wsl3', label: 'WSL 3 runtime', scope: 'windows+wsl',
      files: ['C:\\Program Files\\WSL\\wsl.exe'],
      repair: 'wsl --update reports already latest: WSL 3.1.0.0, kernel 6.18.64.2-1 (measured 2026-12-23). Every mode=wsl exec runs through this runtime.', cmd: null },
    { id: 'wsl2', label: 'WSL 2 distro images', scope: 'windows+wsl',
      files: ['I:\\wsl\\Ubuntu-26.04\\ext4.vhdx'],
      repair: 'Lxss registry: Ubuntu-26.04 + docker-desktop both Version=2, State=running. Images live on I: (131.9 GB vhdx), never C: -- ENOSPC rule from set 10.', cmd: null },
    { id: 'wsl1', label: 'WSL 1 legacy layer', scope: 'windows',
      files: ['C:\\Windows\\System32\\wsl.exe', 'C:\\Windows\\System32\\wslapi.dll'],
      repair: 'wslapi.dll keeps WSL1-era binaries importable; no WSL1 distro is registered on this box. Conversion path: wsl --set-version <distro> 2.', cmd: null },
    { id: 'smb', label: 'Windows SMB (LanmanServer)', scope: 'windows',
      files: ['C:\\Windows\\System32\\drivers\\srv2.sys'],
      repair: 'Shares verified 12/23 (F: retired): D->E:\\, K->M:\\, users->C:\\Users plus default admin shares; legacy Users2 share (was F:\\Users) removed. Sessions: none active. Port 445 answers on every interface -- LAN-trusted only.', cmd: null },
    { id: 'smbd', label: 'smbd daemon (WSL)', scope: 'wsl',
      files: ['\\\\wsl.localhost\\Ubuntu-26.04\\usr\\sbin\\smbd'],
      repair: 'systemctl is-active smbd = active; Samba 4.23.6-Ubuntu-4.23.6+dfsg-1ubuntu2.8 (apt upgradable: 0). nmbd intentionally inactive -- NetBIOS browse off, WSL localhost-forward only.', cmd: null },
    { id: 'samba', label: 'Samba share map', scope: 'wsl',
      files: ['\\\\wsl.localhost\\Ubuntu-26.04\\etc\\samba\\smb.conf'],
      repair: 'testparm shares: users(/mnt/f/Users), D(/mnt/d), E, M, wsl-share(guest ok), home-this-project. Users: this-project:1000, smbsvc:997. Historic peers 192.168.108.50 / 192.168.144.1; no active sessions.', cmd: null },
    { id: 'ubuntu', label: 'Ubuntu-26.04 distro (hosts airflow + smbd)', scope: 'wsl',
      files: ['\\\\wsl.localhost\\Ubuntu-26.04\\usr\\lib\\os-release'],
      repair: 'The WSL distro running smbd, Airflow api-server :8091, the docker-desktop sibling and every mode=wsl exec. present:false means the distro is stopped, not missing.', cmd: null },
    { id: 'mint', label: 'Mint-2 VM', scope: 'mint',
      files: ['E:\\VMware\\Mints\\Mint-2\\Mint-2.vmx'],
      repair: 'Guest 192.168.196.128 (NAT 196.x restored 2026-12-23). SSH banner answers (OpenSSH 9.6p1) but web 80/8080/8443 accepts TCP then goes silent -- owner logs in at the screen to restart nginx. vmrun creds were rejected x4: do not retry, PAM faillock. open-vm-tools 13322 running.', cmd: null }
];

function scrub(text) {
    return String(text == null ? '' : text)
        .replace(/\b(?:MINT_PASS|password|api[_-]?key|token|secret)\s*=\s*\S+/gi, '[redacted]')
        .replace(/sk-[A-Za-z0-9_-]{8,}/g, '[redacted]');
}

function exists(rel) {
    /* Evidence may be a file or a directory (chocolate_server/whatisthis is a
       directory). isFile() reported a real system as absent.
       Absolute evidence (C:\..., \\wsl.localhost\...) must be used as-is --
       path.join would append it to ROOT and check a path that exists nowhere
       (measured 2026-12-23: all eight runtime-stack entries read false). */
    try { return fs.existsSync(path.isAbsolute(rel) ? rel : path.join(ROOT, rel)); } catch (_) { return false; }
}

function readJson(rel) {
    try { return JSON.parse(fs.readFileSync(path.join(ROOT, rel), 'utf8')); } catch (_) { return null; }
}

function probe() {
    const systems = REGISTRY.map(s => {
        const evidence = s.files.map(f => ({ file: f, present: exists(f) }));
        /* Prerequisites are checks that are not a file path (a toolchain, a
           running service). They join the same evidence list, so `present`
           stays one honest conjunction instead of a claim about .py files. */
        for (const pre of (s.prereqs || [])) {
            try { evidence.push(pre()); }
            catch (e) { evidence.push({ file: 'prerequisite', present: false, detail: e.message }); }
        }
        const sys = {
            id: s.id, label: s.label, scope: s.scope,
            evidence,
            present: evidence.length ? evidence.every(e => e.present) : true,
            repair: s.repair,
            repairable: s.cmd !== null
        };
        if (typeof s.state === 'function') {
            try { sys.state = s.state(); } catch (e) { sys.state = { error: e.message }; }
        }
        return sys;
    });
    const map = readJson('data/server_map.json');
    const gs = readJson('data/gs_pipeline_state.json');
    const plan = fs.existsSync(path.join(ROOT, 'MIGRATION_PLAN.md'))
        ? fs.readFileSync(path.join(ROOT, 'MIGRATION_PLAN.md'), 'utf8') : '';
    const tasks = plan.split(/\r?\n/).filter(l => /^\s*- \[[ xX]\]\s+\*\*TASK-/.test(l));
    return {
        ok: true,
        systems,
        counts: {
            total: systems.length,
            present: systems.filter(s => s.present).length,
            repairable: systems.filter(s => s.repairable).length,
            /* A system can be present and still have produced nothing; these two
               stop "the files exist" from being read as "the job was done". */
            built: systems.filter(s => s.state && s.state.built === true).length,
            not_built: systems.filter(s => s.state && s.state.built === false).length
        },
        localhost_map: map ? {
            generated_at: map.generated_at,
            windows_listeners: (map.windows && map.windows.listeners || []).length,
            wsl_units: (map.wsl && map.wsl.units || []).length,
            mint_reachable: !!(map.mint && map.mint.reachable),
            mint_listeners: (map.mint && map.mint.listeners || []).length
        } : null,
        gs_pipeline: gs ? { ok: gs.ok, mode: gs.mode, warnings: (gs.preflight && gs.preflight.warnings || []).length } : null,
        plan: { total: tasks.length, done: tasks.filter(l => /- \[[xX]\]/.test(l)).length }
    };
}

function planTasks() {
    try {
        const text = fs.readFileSync(path.join(ROOT, 'MIGRATION_PLAN.md'), 'utf8');
        return text.split(/\r?\n/).map((line, i) => {
            const m = line.match(/^\s*- \[([ xX])\]\s+\*\*(TASK-\d+)\*\*:\s*(.*)$/);
            return m ? { line: i + 1, task: m[2], done: m[1].toLowerCase() === 'x', text: m[3].replace(/\*\*/g, '') } : null;
        }).filter(Boolean);
    } catch (_) { return []; }
}

/* Fixed whitelist: id -> argv. No caller string reaches execFile as a command. */
const COMMANDS = {
    'refresh-map': { exe: PY, args: [path.join(ROOT, 'data', 'server_map_refresh.py')], cwd: ROOT, ms: 120000 },
    'gs-check': { exe: 'powershell.exe', args: ['-NoProfile', '-File', path.join(ROOT, 'gs_pipeline.ps1'), '-Mode', 'check'], cwd: ROOT, ms: 120000 },
    /* status only reads K:\drive_index\state.json -- seconds, not a full rescan
       (a full scan of M: took 257 s and must stay a manual drive_find call). */
    'drive-status': { exe: process.execPath, args: [path.join(ROOT, 'data', 'drive_find.cjs'), 'status'], cwd: ROOT, ms: 30000 },
    /* The dll build is the one long command in the whitelist: Nuitka generates
       a C backend, MSVC compiles it and links a onefile exe -- minutes, not
       the seconds the checks above need. module's own output is the proof. */
    'dll-build': { exe: PY, args: [path.join(ROOT, 'build_dll.py')], cwd: ROOT, ms: 1800000 }
};

function repair(id, run, done) {
    const entry = REGISTRY.find(s => s.id === id);
    if (!entry) return done({ ok: false, error: 'unknown system id' });
    if (!entry.cmd) return done({ ok: false, error: 'no automated repair for ' + id + '; guidance only', guidance: entry.repair });
    const spec = COMMANDS[entry.cmd];
    if (!spec) return done({ ok: false, error: 'repair command not installed' });
    if (!run) {
        return done({ ok: true, dry_run: true, id, guidance: entry.repair,
            command: spec.exe + ' ' + spec.args.map(a => path.isAbsolute(a) ? path.basename(a) : a).join(' '),
            note: 'POST with run=true to execute this fixed whitelist command.' });
    }
    execFile(spec.exe, spec.args, { cwd: spec.cwd, timeout: spec.ms, maxBuffer: 2 * 1024 * 1024,
        windowsHide: true, env: Object.assign({}, process.env) }, (err, stdout, stderr) => {
        done({
            ok: !err,
            id,
            ran: true,
            exit: err ? (err.code || 1) : 0,
            stdout: scrub(stdout).slice(-4000),
            stderr: scrub(stderr).slice(-4000),
            error: err ? scrub(err.message).slice(0, 400) : null
        });
    });
}

function hashFile(p, algo) {
    const allowed = ['md5', 'sha1', 'sha256', 'sha512'];
    const alg = allowed.includes(algo) ? algo : 'sha256';
    const raw = String(p || '').trim();
    if (!path.isAbsolute(raw) || raw.includes('..')) return { ok: false, error: 'absolute path within an allowed root required' };
    const abs = path.resolve(raw);
    const roots = [ROOT, 'C:\\Users\\User', 'E:\\sara_memory', 'D:\\sara_memory', 'C:\\mnt'];
    if (!roots.some(r => abs.toLowerCase().startsWith(r.toLowerCase() + path.sep))) {
        return { ok: false, error: 'path outside allowed roots' };
    }
    try {
        if (!fs.statSync(abs).isFile()) return { ok: false, error: 'not a file' };
        const h = crypto.createHash(alg);
        return new Promise((resolve, reject) => {
            const stream = fs.createReadStream(abs);
            stream.on('data', d => h.update(d));
            stream.on('error', reject);
            stream.on('end', () => resolve({ ok: true, path: abs, algorithm: alg, hash: h.digest('hex') }));
        });
    } catch (e) { return { ok: false, error: e.message }; }
}

module.exports = { REGISTRY, probe, planTasks, repair, hashFile, scrub };
