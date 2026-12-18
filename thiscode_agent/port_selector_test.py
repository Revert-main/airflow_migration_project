"""Focused test for the port-first / PID-lazy selector.

The Windows half is measured for real (netstat + tasklist). The WSL and
Mint halves are simulated failures: both were unreachable when this was
written, and a timeout must degrade to a note, never raise.
"""
import subprocess
import sys

from core.config import MachineConfig, MachineType
from scanner.localhost_scanner import SynthetixScanner, parse_port_selection

FAILS = []


def check(name, cond, detail=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('  ' + detail if detail else ''))
    if not cond:
        FAILS.append(name)


def machine(mid, mtype, host='127.0.0.1', user='tester'):
    return MachineConfig(
        machine_id=mid, machine_type=mtype, hostname=mid, ip_address=host,
        username=user, home_dir='C:\\', temp_dirs=[], hidden_dirs=[],
        safe_mode_paths=[], part1_root='', part2_root='', memory_root='',
        api_keys_path='', opencode_config_path='', thiscode_config_path='',
        chocolate_server_path='', airflow_dags_path='', localhost_ports={})


# ---- selection parser ----
check('parse: comma list', parse_port_selection('80,8788,8091') == [80, 8091, 8788])
check('parse: list dedupe + sort', parse_port_selection([8788, 80, 80]) == [80, 8788])
check('parse: range', parse_port_selection('8080-8083') == [8080, 8081, 8082, 8083])
check('parse: drops junk', parse_port_selection('80,abc,0,70000,-1') == [80])
check('parse: empty', parse_port_selection('') == [])

scanner = SynthetixScanner(config=None)
win = machine('windows', MachineType.WINDOWS)

# ---- port-first listing (real netstat) ----
listing = scanner.list_ports(win)
check('list: reachable', listing['reachable'] is True, listing.get('note', ''))
check('list: pid not resolved', listing['pid_resolved'] is False)
check('list: rows carry no pid', all(p['process_id'] == 0 for p in listing['ports']))
check('list: has port 80', any(p['port'] == 80 for p in listing['ports']))
check('list: count matches', listing['count'] == len(listing['ports']))

# ---- selected pid lookup (real tasklist) ----
# Pick live ports from the listing instead of hard-coding service ports:
# 8788 was listening at the start of this session and closed later, so a
# fixed port would turn a healthy selector into a flaky test.
live = [p['port'] for p in listing['ports'] if p['port'] < 49152][:2]
sel = scanner.select_pids(win, live + [59999])
by = {p['port']: p for p in sel['ports']}
check('select: pid resolved flag', sel['pid_resolved'] is True)
check('select: only selected', [p['port'] for p in sel['ports']] == sorted(live) + [59999])
for port in live:
    check('select: %d has pid' % port, by[port]['process_id'] > 0, str(by[port]))
    check('select: %d has name' % port, bool(by[port]['process_name']), by[port]['process_name'])
check('select: 59999 closed', by[59999]['state'] == 'closed', by[59999]['note'])

# ---- remote halves degrade, never raise ----
real_run = subprocess.run


def boom(*a, **k):
    raise subprocess.TimeoutExpired(a[0] if a else 'cmd', 1)


subprocess.run = boom
try:
    wsl = scanner.list_ports(machine('wsl', MachineType.WSL))
    check('wsl: timeout -> note', wsl['reachable'] is False and 'wsl' in wsl['note'].lower(), wsl['note'])
    wsl_sel = scanner.select_pids(machine('wsl', MachineType.WSL), '8091')
    check('wsl: unmeasured port is unreachable, not closed',
          wsl_sel['ports'][0]['state'] == 'unreachable', str(wsl_sel['ports'][0]))
    mint = scanner.list_ports(machine('linux', MachineType.MINT,
                                      host='192.168.108.128', user='mint'))
    check('mint: timeout -> note', mint['reachable'] is False and 'ssh' in mint['note'].lower(), mint['note'])
finally:
    subprocess.run = real_run

# ---- ss parsing (Linux/WSL row shape) ----
sample = ('State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n'
          'LISTEN 0      4096   0.0.0.0:8091       0.0.0.0:*  users:(("airflow",pid=392,fd=9))\n'
          'LISTEN 0      511    127.0.0.1:5433     0.0.0.0:*  users:(("postgres",pid=298,fd=6))\n')
rows, pids, note = scanner._parse_ss_output(sample, with_pid=True)
check('ss: parsed two', sorted(pids) == [5433, 8091], str(pids))
check('ss: pid + name', pids.get(8091) == 392 and rows[0].process_name == 'airflow', str(rows[0]))

# A listener whose owner ss cannot see (other user, no root) must stay
# unattributed -- pid 0 is "not visible", not the System Idle Process.
hidden = ('State  Recv-Q Send-Q Local Address:Port Peer Address:Port Process\n'
          'LISTEN 0      511    127.0.0.1:6379     0.0.0.0:*\n')
hrows, hpids, _ = scanner._parse_ss_output(hidden, with_pid=True)
check('ss: hidden owner stays unnamed',
      hpids.get(6379) == 0 and hrows[0].process_name == '', str(hrows[0]))

print()
if FAILS:
    print('FAILED: ' + ', '.join(FAILS))
    sys.exit(1)
print('ALL PASS')
