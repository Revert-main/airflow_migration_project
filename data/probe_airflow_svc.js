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

// time: real 2026-12-26T13:03:20.324Z  |  warped 2026-12-26T13:03:21.255Z (+00:00:00.752)  |  5.0x  |  saved 0.752s  |  real 00:00:00.376  |  modelled 00:00:01.128  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
