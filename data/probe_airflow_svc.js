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

// time: real 2026-11-25T08:34:06.012Z  |  warped 2026-11-25T08:34:50.822Z (+00:00:03.528)  |  5.0x  |  saved 3.528s  |  real 00:00:01.764  |  modelled 00:00:05.292  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
