#!/usr/bin/env python3
"""ctl.py — supervisor for the SARA tunnel pair (no orphans, no stale PIDs).

usage:
  python ctl.py start   [-secret S] [-port P] [-public Q] [-to HOST:PORT] [-pool N]
  python ctl.py stop
  python ctl.py restart [same opts as start]
  python ctl.py status
  python ctl.py test    [host] [public-port]

start always stops leftovers first (quietly), then launches exactly one
server + one client and records their PIDs. stop kills only those PIDs.
"""
import json
import os
import socket
import subprocess
import sys
import time

BASE = os.path.dirname(os.path.abspath(__file__))
PIDFILE = os.path.join(BASE, '.tunnel.pids.json')
LOCKFILE = os.path.join(BASE, '.tunnel.lock')


def owners_many(ports):
    """{port: [pids]} for many ports in one powershell call (shared binds visible)."""
    plist = ','.join(str(int(p)) for p in ports)
    out = ps_once(
        "Get-NetTCPConnection -LocalPort %s -State Listen -ErrorAction SilentlyContinue |"
        " ForEach-Object { $_.LocalPort.ToString() + '=' + $_.OwningProcess.ToString() }" % plist)
    res = {}
    for line in out.splitlines():
        if '=' in line:
            k, _, v = line.partition('=')
            if k.strip().isdigit() and v.strip().lstrip('-').isdigit():
                res.setdefault(int(k.strip()), [])
                if int(v.strip()) not in res[int(k.strip())]:
                    res[int(k.strip())].append(int(v.strip()))
    return res


def find_tunnel_pids():
    """All PIDs of processes running sara_tunnel (any generation)."""
    found = []
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-Command',
             "Get-CimInstance Win32_Process -Filter \"Name='python.exe' OR Name='node.exe'\" |"
             " Where-Object { $_.CommandLine -match 'sara_tunnel' } |"
             " Select-Object -ExpandProperty ProcessId"],
            capture_output=True, text=True, errors='replace', timeout=30)
        for line in (out.stdout or '').splitlines():
            line = line.strip()
            if line.isdigit() and int(line) != os.getpid():
                found.append(int(line))
    except Exception:
        pass
    return found


def acquire_lock():
    """Single-flight: refuse if another ctl start/restart is running."""
    try:
        if os.path.exists(LOCKFILE):
            try:
                with open(LOCKFILE, encoding='utf8') as f:
                    d = json.load(f)
                age = time.time() - float(d.get('at', 0))
                if age < 120 and alive(int(d.get('pid', -1))):
                    return False
            except Exception:
                pass
        with open(LOCKFILE, 'w', encoding='utf8') as f:
            json.dump({'pid': os.getpid(), 'at': time.time()}, f)
        return True
    except Exception:
        return True


def release_lock():
    try:
        if os.path.exists(LOCKFILE):
            os.remove(LOCKFILE)
    except Exception:
        pass
LOGDIR = os.path.join(os.environ.get('TEMP', os.path.expandvars('%TEMP%')), 'opencode')
PY = getattr(sys, '_base_executable', None) or sys.executable
_SECRET_FILE = os.path.join(BASE, '.tunnel.secret')


def _load_secret():
    """Tunnel secret comes from the env or tunnel/.tunnel.secret, never from source."""
    s = os.environ.get('SARA_TUNNEL_SECRET', '').strip()
    if s:
        return s
    try:
        with open(_SECRET_FILE, 'r', encoding='utf-8') as fh:
            s = fh.read().strip()
        if s:
            return s
    except OSError:
        pass
    log('WARNING: no tunnel secret in SARA_TUNNEL_SECRET or %s' % _SECRET_FILE)
    return ''


SECRET = _load_secret()
PORT = 4100
PUBLIC = 4125
TARGET = '127.0.0.1:25'
POOL = 4


def log(*a):
    print(*a, flush=True)


def taskkill(pid):
    """Kill PID quietly. Returns True if it existed."""
    try:
        r = subprocess.run(['taskkill', '/PID', str(pid), '/F'],
                           capture_output=True, timeout=10)
        return r.returncode == 0
    except Exception:
        return False


def ps_once(script, timeout=25):
    """Run one PowerShell snippet, return stdout (single invocation = fast)."""
    try:
        r = subprocess.run(['powershell', '-NoProfile', '-Command', script],
                           capture_output=True, text=True, errors='replace',
                           timeout=timeout)
        return (r.stdout or '').strip()
    except Exception:
        return ''


def alive_many(pids):
    """{pid: bool} for many PIDs in one powershell call."""
    ids = ','.join(str(int(p)) for p in pids if str(p).isdigit() if int(p) > 0)
    if not ids:
        return {}
    out = ps_once(
        "$m=@{}; foreach ($i in %s) {"
        " $p=Get-Process -Id $i -ErrorAction SilentlyContinue;"
        " $m[$i]=($p -ne $null -and -not $p.HasExited) };"
        " $m.GetEnumerator() | ForEach-Object { $_.Key.ToString() + '=' + $_.Value.ToString() }" % ids)
    res = {}
    for line in out.splitlines():
        if '=' in line:
            k, _, v = line.partition('=')
            if k.strip().lstrip('-').isdigit():
                res[int(k.strip())] = (v.strip().lower() == 'true')
    return res


def alive(pid):
    """Existence check via Get-Process (proven reliable in this environment)."""
    try:
        return alive_many([pid]).get(int(pid), False)
    except Exception:
        return False


def read_pids():
    try:
        with open(PIDFILE, encoding='utf8') as f:
            d = json.load(f)
        if isinstance(d, dict):
            return d
    except Exception:
        pass
    return {}


def write_pids(d):
    try:
        with open(PIDFILE, 'w', encoding='utf8') as f:
            json.dump(d, f)
    except Exception as e:
        log('pidfile write failed:', e)


def port_open(host, port):
    try:
        s = socket.create_connection((host, port), timeout=3)
        try:
            s.close()
        except Exception:
            pass
        return True
    except Exception:
        return False


def do_stop():
    d = read_pids()
    killed = []
    for key in ('server', 'client'):
        pid = d.get(key)
        if isinstance(pid, int) and taskkill(pid):
            killed.append('%s=%d' % (key, pid))
    try:
        if os.path.exists(PIDFILE):
            os.remove(PIDFILE)
    except Exception:
        pass
    # safety sweep: loop until no sara_tunnel process remains (quiet)
    for _ in range(4):
        found = find_tunnel_pids()
        if not found:
            break
        for pid in found:
            if taskkill(pid):
                killed.append('sweep=%d' % pid)
        time.sleep(1)
    left = find_tunnel_pids()
    if left:
        log('WARN: survivors: ' + ','.join(str(p) for p in left))
    for _ in range(3):
        stuck = []
        for p, owners in owners_many((PORT, PUBLIC)).items():
            for own in owners:
                if own != os.getpid():
                    stuck.append((p, own))
        if not stuck:
            break
        for p, own in stuck:
            if taskkill(own):
                killed.append('port%d=%d' % (p, own))
        time.sleep(1)
    for lf in ('.tunnel-server.lock', '.tunnel-client.lock'):
        try:
            p = os.path.join(BASE, lf)
            if os.path.exists(p):
                os.remove(p)
                killed.append('lock:' + lf)
        except Exception:
            pass
    log('stopped' + (': ' + ', '.join(killed) if killed else ' (nothing running)'))


def proc_cmdline(pid):
    try:
        out = subprocess.run(
            ['powershell', '-NoProfile', '-Command',
             "Get-CimInstance Win32_Process -Filter \"ProcessId=%d\" |"
             " Select-Object -ExpandProperty CommandLine" % int(pid)],
            capture_output=True, text=True, errors='replace', timeout=20)
        return (out.stdout or '').strip()
    except Exception:
        return ''


def adopt_existing(port, public):
    """If a live tunnel server already owns both ports, adopt it (no churn)."""
    try:
        owns = owners_many((port, public))
        oc, op = owns.get(port, []), owns.get(public, [])
        if len(oc) != 1 or len(op) != 1 or oc[0] != op[0] or not alive(oc[0]):
            return None
        own_c = oc[0]
        if 'sara_tunnel_server' not in proc_cmdline(own_c):
            return None
        cli = -1
        for pid in find_tunnel_pids():
            if pid != own_c and 'sara_tunnel_client' in proc_cmdline(pid) and alive(pid):
                cli = pid
                break
        return (own_c, cli)
    except Exception:
        return None


def start_client_only(secret, port, target, pool):
    """Launch just a client against the already-running server."""
    th, _, tp = target.partition(':')
    DET = 0x00000008
    cli_log = open(os.path.join(LOGDIR, 'tun_cli.log'), 'a', encoding='utf8', errors='replace')
    cli = subprocess.Popen(
        [PY, os.path.join(BASE, 'sara_tunnel_client.py'),
         '--server', '127.0.0.1:%d' % port, '--secret', secret,
         '--tunnel', 'smtp:%s:%s' % (th, tp), '--pool', str(pool)],
        cwd=os.path.dirname(BASE), stdout=cli_log, stderr=subprocess.STDOUT,
        creationflags=DET)
    time.sleep(3)
    if alive(cli.pid):
        log('client-only started pid=%d' % cli.pid)
        return cli.pid
    log('client-only failed to stay up')
    return -1


def do_start(secret, port, public, target, pool):
    for attempt in range(1, 4):
        adopted = adopt_existing(port, public)
        if adopted:
            srv_pid, cli_pid = adopted
            if cli_pid < 0 or not alive(cli_pid):
                log('adopted server pid=%d but no live client — launching client only' % srv_pid)
                cli_pid = start_client_only(secret, port, target, pool)
            write_pids({'server': srv_pid, 'client': cli_pid, 'port': port,
                        'public': public, 'target': target, 'at': time.time()})
            log('already running: server pid=%d client pid=%d — adopted, no restart (attempt %d)' % (srv_pid, cli_pid, attempt))
            return (True, srv_pid, cli_pid)
        if attempt < 3:
            log('no healthy pair (attempt %d/3), retrying adopt in 5s before any kill' % attempt)
            time.sleep(5)
    do_stop()
    time.sleep(2)
    for p in (port, public):
        if port_open('127.0.0.1', p):
            log('ABORT: port %d still held after cleanup — kill manually and retry' % p)
            return (False, -1, -1)
    os.makedirs(LOGDIR, exist_ok=True)
    th, _, tp = target.partition(':')
    DET = 0x00000008  # DETACHED_PROCESS: survives this console
    srv_log = open(os.path.join(LOGDIR, 'tun_srv.log'), 'a', encoding='utf8', errors='replace')
    cli_log = open(os.path.join(LOGDIR, 'tun_cli.log'), 'a', encoding='utf8', errors='replace')
    srv = subprocess.Popen(
        [PY, os.path.join(BASE, 'sara_tunnel_server.py'),
         '--port', str(port), '--secret', secret,
         '--tunnel', 'smtp:%d' % public],
        cwd=os.path.dirname(BASE), stdout=srv_log, stderr=subprocess.STDOUT,
        creationflags=DET)
    cli = subprocess.Popen(
        [PY, os.path.join(BASE, 'sara_tunnel_client.py'),
         '--server', '127.0.0.1:%d' % port, '--secret', secret,
         '--tunnel', 'smtp:%s:%s' % (th, tp), '--pool', str(pool)],
        cwd=os.path.dirname(BASE), stdout=cli_log, stderr=subprocess.STDOUT,
        creationflags=DET)
    write_pids({'server': srv.pid, 'client': cli.pid, 'port': port,
                'public': public, 'target': target, 'at': time.time()})
    time.sleep(4)
    ok_srv, ok_cli = alive(srv.pid), alive(cli.pid)
    log('server pid=%d alive=%s | client pid=%d alive=%s' % (srv.pid, ok_srv, cli.pid, ok_cli))
    if port_open('127.0.0.1', public):
        log('public port %d accepting' % public)
    else:
        log('WARN: public port %d not accepting yet' % public)
    return (ok_srv and ok_cli, srv.pid, cli.pid)


def do_status():
    d = read_pids()
    if not d:
        log('status: stopped (no pidfile)')
        return False
    port = d.get('port', PORT)
    pub = d.get('public', PUBLIC)
    s = alive(d.get('server', -1))
    c = alive(d.get('client', -1))
    log('server pid=%s alive=%s | client pid=%s alive=%s' % (d.get('server'), s, d.get('client'), c))
    log('agent 127.0.0.1:%s open=%s | public 127.0.0.1:%s open=%s' % (
        port, port_open('127.0.0.1', port), pub, port_open('127.0.0.1', pub)))
    return s and c


def do_test(host='127.0.0.1', public=4125):
    r = subprocess.run([PY, os.path.join(BASE, 'test_smtp.py'), host, str(public)],
                       capture_output=True, text=True, errors='replace', timeout=120)
    print(r.stdout[-3000:] if r.stdout else '')
    if r.stderr:
        print(r.stderr[-1000:])
    log('test exit=%d' % r.returncode)
    return r.returncode == 0


def main():
    if len(sys.argv) < 2 or sys.argv[1] in ('-h', '--help', 'help'):
        print(__doc__.strip())
        raise SystemExit(0)
    cmd = sys.argv[1]
    rest = sys.argv[2:]

    def opt(name, default):
        if name in rest:
            i = rest.index(name)
            if i + 1 < len(rest):
                return rest[i + 1]
        return default

    if cmd == 'stop':
        do_stop()
    elif cmd == 'status':
        raise SystemExit(0 if do_status() else 1)
    elif cmd in ('start', 'restart'):
        if not acquire_lock():
            log('ABORT: another ctl start is already running')
            raise SystemExit(3)
        time.sleep(1)
        try:
            with open(LOCKFILE, encoding='utf8') as f:
                holder = json.load(f).get('pid')
            if holder != os.getpid():
                log('ABORT: lock lost to pid %s (overlapping run)' % holder)
                raise SystemExit(3)
        except SystemExit:
            raise
        except Exception:
            pass
        try:
            ok, srv_pid, cli_pid = do_start(str(opt('--secret', SECRET)), int(opt('--port', PORT)),
                                           int(opt('--public', PUBLIC)), str(opt('--to', TARGET)),
                                           int(opt('--pool', POOL)))
            if ok:
                owns = owners_many((int(opt('--port', PORT)), int(opt('--public', PUBLIC))))
                oc, op = owns.get(int(opt('--port', PORT)), []), owns.get(int(opt('--public', PUBLIC)), [])
                d = read_pids()
                if oc == [d.get('server')] and op == [d.get('server')]:
                    log('ports verified: solely owned by our server pid=%s' % d.get('server'))
                else:
                    log('ports owned by %s/%s, not solely our server %s — killing our shadow pair, then re-adopting' % (
                        oc, op, d.get('server')))
                    taskkill(srv_pid)
                    taskkill(cli_pid)
                    time.sleep(2)
                    adopted = adopt_existing(int(opt('--port', PORT)), int(opt('--public', PUBLIC)))
                    if adopted:
                        srv_pid2, cli_pid2 = adopted
                        write_pids({'server': srv_pid2, 'client': cli_pid2,
                                    'port': int(opt('--port', PORT)), 'public': int(opt('--public', PUBLIC)),
                                    'target': str(opt('--to', TARGET)), 'at': time.time()})
                        log('adopted healthy incumbent: server pid=%d client pid=%d' % (srv_pid2, cli_pid2))
                        ok = True
                    else:
                        ok = False
        finally:
            release_lock()
        raise SystemExit(0 if ok else 1)
    elif cmd == 'test':
        host = rest[0] if len(rest) > 0 else '127.0.0.1'
        pub = int(rest[1]) if len(rest) > 1 else PUBLIC
        raise SystemExit(0 if do_test(host, pub) else 1)
    else:
        print('unknown cmd: ' + cmd)
        raise SystemExit(2)


if __name__ == '__main__':
    main()
