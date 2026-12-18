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

// time: real 2026-12-16T04:04:06.052Z  |  warped 2026-12-16T04:04:30.493Z (+00:00:16.225)  |  5.0x  |  saved 16.225s  |  real 00:00:08.112  |  modelled 00:00:24.337  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
