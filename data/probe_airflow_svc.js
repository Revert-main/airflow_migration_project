const { execSync } = require('child_process');
function wsl(args, label) {
  try {
    const out = execSync('wsl -d Ubuntu-26.04 -- ' + args, { encoding: 'utf8', timeout: 40000 });
    console.log('--- ' + label + ' ---\n' + out.trim().slice(0, 900));
  } catch (e) {
    const msg = ((e.stdout || '') + (e.stderr || '')).trim();
    console.log('--- ' + label + ' ---\n' + (msg || 'FAILED').slice(0, 400));
  }
}
wsl('systemctl --user is-active airflow-standalone', 'systemd user service active?');
wsl('systemctl --user list-units --type=service --state=running --no-pager', 'running user services');
wsl('ps -eo pid,cmd --no-headers', 'processes (airflow lines)');

// time: real 2026-10-23T16:21:45.240Z  |  warped 2026-10-23T16:21:46.108Z (+00:00:00.672)  |  5.0x  |  saved 0.672s  |  real 00:00:00.337  |  modelled 00:00:01.009  |  Bot-Joy release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
