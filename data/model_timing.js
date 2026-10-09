const say=(o)=>require('fs').appendFileSync('C:/Users/User/airflow_migration_project/data/model_timing.txt', JSON.stringify(o)+'\n');
const { spawn } = require('child_process');
const EXE = 'C:\\Users\\User\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.exe';
const Q = 'scheduler ของ airflow เป็นอะไรสถานะ และถ้าตายต้องดูอะไรก่อน ให้คำสั่งที่พิมพ์ได้เลย';
const models = ['opencode/space-bunny-free','opencode/nemotron-3.5-lightning-free','opencode/ling-3.1-flash-free','opencode/mimo-v2.6-flash-free','opencode/big-pickle'];
const OUT='C:/Users/User/airflow_migration_project/data/model_timing.txt';
const { spawn } = require('child_process');
const EXE = 'C:\\Users\\User\\AppData\\Roaming\\npm\\node_modules\\opencode-ai\\bin\\opencode.exe';
const Q = 'scheduler ของ airflow เป็นอะไรสถานะ และถ้าตายต้องดูอะไรก่อน ให้คำสั่งที่พิมพ์ได้เลย';
const models = ['opencode/space-bunny-free','opencode/nemotron-3.5-lightning-free','opencode/ling-3.1-flash-free','opencode/mimo-v2.6-flash-free','opencode/big-pickle'];
const OUT='C:/Users/User/airflow_migration_project/data/model_timing.txt';
require('fs').writeFileSync(OUT,'');
const say=(o)=>require('fs').appendFileSync(OUT, JSON.stringify(o)+'\n');
function once(model) {
  return new Promise((res) => {
    const t0 = Date.now();
    const args = model ? ['run', '--model', model, Q] : ['run', Q];
    let out = '', err = '';
    const c = spawn(EXE, args, { cwd: 'C:/Users/User/airflow_migration_project',
      windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    const kill = setTimeout(() => { try { c.kill(); } catch (e) {} }, 100000);
    c.stdout.on('data', d => { out += d.toString(); });
    c.stderr.on('data', d => { err += d.toString(); });
    c.on('error', e => { clearTimeout(kill); res({ model, err: e.message, ms: Date.now() - t0 }); });
    c.on('close', code => {
      clearTimeout(kill);
      const text = out.replace(/\r/g, '').trim();
      res({ model: model || '(config default)', code, ms: Date.now() - t0,
            chars: text.length, head: text.slice(0, 120).replace(/\n/g, ' | '),
            errTail: err.trim().slice(-100) });
    });
  });
}
(async () => {
  for (const m of models) {
    const r = await once(m);
    say(r);
  }
})();

// time: real 2026-10-07T10:36:26.119Z  |  warped 2026-10-07T10:36:26.514Z (+00:00:00.307)  |  5.0x  |  saved 0.307s  |  real 00:00:00.154  |  modelled 00:00:00.461  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
