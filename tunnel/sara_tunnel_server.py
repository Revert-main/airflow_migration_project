#!/usr/bin/env python3
"""sara-tunnel-server.py — public side of the SARA tunnel (our own ngrok/playit).

Single agent port (first JSON line decides control vs stream). The agent dials
OUTBOUND here, so it needs no port-forward on its side. Public listeners forward
inbound connections through pooled agent data channels to the agent's target.
No accounts, no cards, no dashboard — one shared secret. Stdlib only.

Usage:
  python sara_tunnel_server.py --port 4100 --secret <secret> --tunnel smtp:4125 [--tunnel web:4180]
"""

import argparse
import hmac
import json
import os
import select as _select
import socket
import threading
import time

POOL_MAX_IDLE = 45.0
WAIT_TIMEOUT = 15.0
CONTROL_TIMEOUT = 60.0

_CTL_SEND_LOCK = threading.Lock()


def send_lines(sockets, payload):
    with _CTL_SEND_LOCK:
        for s in sockets:
            try:
                s.sendall(payload)
            except Exception:
                pass


def log(*args):
    print(time.strftime('%Y-%m-%dT%H:%M:%S'), *args, flush=True)


def read_header(sock, timeout=15.0):
    """Read one \\n-terminated JSON line. Returns (dict_or_None, rest_bytes)."""
    sock.settimeout(timeout)
    buf = b''
    try:
        while True:
            chunk = sock.recv(4096)
            if not chunk:
                return None, buf
            buf += chunk
            i = buf.find(b'\n')
            if i >= 0:
                try:
                    return json.loads(buf[:i].decode('utf8')), buf[i + 1:]
                except Exception:
                    return None, b''
    except Exception:
        return None, buf
    finally:
        try:
            sock.settimeout(None)
        except Exception:
            pass


def pipe(a, b, label):
    def pump(src, dst):
        try:
            while True:
                d = src.recv(32768)
                if not d:
                    break
                dst.sendall(d)
        except Exception:
            pass
        finally:
            for s in (a, b):
                try:
                    s.shutdown(socket.SHUT_RDWR)
                except Exception:
                    pass
                try:
                    s.close()
                except Exception:
                    pass

    t1 = threading.Thread(target=pump, args=(a, b), daemon=True)
    t2 = threading.Thread(target=pump, args=(b, a), daemon=True)
    t1.start()
    t2.start()


class Tunnel:
    def __init__(self, name, public_port):
        self.name = name
        self.public_port = public_port
        self.lock = threading.Lock()
        self.agents = set()
        self.pool = []      # list of dict(sock=, id=, rest=, at=)
        self.waiting = []   # list of inbound sockets

    def assign(self):
        now = time.monotonic()
        paired = 0
        used = []
        with self.lock:
            keep = []
            for s in self.pool:
                try:
                    s['sock'].getpeername()
                    age_ok = (now - s['at']) <= POOL_MAX_IDLE
                    if age_ok:
                        r, _, _ = _select.select([s['sock']], [], [], 0)
                        if r and not s['sock'].recv(16, socket.MSG_PEEK):
                            age_ok = False  # FIN — peer closed
                except Exception:
                    age_ok = False
                if age_ok:
                    keep.append(s)
                else:
                    try:
                        s['sock'].close()
                    except Exception:
                        pass
            self.pool = keep
            while self.waiting and self.pool:
                inbound = self.waiting.pop(0)
                slot = self.pool.pop(0)
                try:
                    slot['sock'].settimeout(None)
                except Exception:
                    pass
                try:
                    if slot['rest']:
                        inbound.sendall(slot['rest'])
                except Exception:
                    pass
                pipe(inbound, slot['sock'], '%s/%s' % (self.name, slot['id']))
                used.append(slot['id'])
                paired += 1
            need = len(self.waiting)
            agents = list(self.agents)
        if used:
            send_lines(agents, (json.dumps({'type': 'stream-used', 'tunnel': self.name, 'ids': used}) + '\n').encode())
        if need:
            send_lines(agents, (json.dumps({'type': 'need-stream', 'tunnel': self.name, 'count': need}) + '\n').encode())
        return paired


class Server:
    def __init__(self, port, secret, tunnels):
        self.port = port
        self.secret = secret
        self.tunnels = {t[0]: Tunnel(t[0], t[1]) for t in tunnels}

    def handle_agent(self, sock):
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except Exception:
            pass
        msg, rest = read_header(sock)
        if not msg or not isinstance(msg, dict) or msg.get('type') == 'stream':
            if msg and msg.get('type') == 'stream':
                self.handle_stream(sock, msg, rest)
            else:
                try:
                    sock.close()
                except Exception:
                    pass
            return
        if msg.get('type') != 'register' or not hmac.compare_digest(
                str(msg.get('secret', '')), self.secret):
            try:
                sock.sendall((json.dumps({'type': 'error', 'error': 'bad auth'}) + '\n').encode())
            except Exception:
                pass
            try:
                sock.close()
            except Exception:
                pass
            log('control rejected (bad auth)')
            return
        names = msg.get('tunnels') if isinstance(msg.get('tunnels'), list) else []
        registered = []
        for n in names:
            t = self.tunnels.get(str(n))
            if t:
                with t.lock:
                    t.agents.add(sock)
                registered.append(t.name)
        try:
            sock.sendall((json.dumps({'type': 'registered', 'ok': True, 'tunnels': registered}) + '\n').encode())
        except Exception:
            pass
        log('agent registered tunnels=[' + ','.join(registered) + ']')
        try:
            f = sock.makefile('rb')
            sock.settimeout(CONTROL_TIMEOUT)
            while True:
                line = f.readline()
                if not line:
                    break
                try:
                    m = json.loads(line.decode('utf8'))
                except Exception:
                    continue
                if isinstance(m, dict) and m.get('type') == 'ping':
                    try:
                        sock.sendall(b'{"type":"pong"}\n')
                    except Exception:
                        break
        except Exception:
            pass
        finally:
            for t in self.tunnels.values():
                with t.lock:
                    t.agents.discard(sock)
            try:
                sock.close()
            except Exception:
                pass

    def handle_stream(self, sock, msg, rest=b''):
        if not msg.get('id') or not msg.get('tunnel'):
            try:
                sock.close()
            except Exception:
                pass
            return
        t = self.tunnels.get(str(msg.get('tunnel')))
        if not t:
            try:
                sock.close()
            except Exception:
                pass
            return
        entry = {'sock': sock, 'id': str(msg.get('id')),
                 'rest': rest or b'', 'at': time.monotonic()}
        with t.lock:
            t.pool.append(entry)

        def watch():
            # Consumes pre-pairing bytes into entry['rest'] (assign() flushes
            # them to the inbound side). Consuming keeps the kernel buffer
            # empty so a FIN behind buffered bytes is still visible.
            # select runs outside the lock; recheck + recv run INSIDE it so a
            # pump thread can never recv concurrently with this recv.
            import select as _select
            paired = False
            try:
                while True:
                    try:
                        r, _, _ = _select.select([sock], [], [], 1.0)
                    except Exception:
                        break
                    with t.lock:
                        still = any(s['sock'] is sock for s in t.pool)
                        if not still:
                            paired = True
                            return  # paired — pipe threads own this socket now
                        if r:
                            try:
                                sock.settimeout(1.0)
                                d = sock.recv(65536)
                            except socket.timeout:
                                continue
                            except Exception:
                                break  # dead (RST etc.) — remove from pool
                            finally:
                                try:
                                    sock.settimeout(None)
                                except Exception:
                                    pass
                            if not d:
                                break  # peer closed
                            entry['rest'] += d
            except Exception:
                pass
            finally:
                if not paired:
                    with t.lock:
                        t.pool = [s for s in t.pool if s['sock'] is not sock]
                    try:
                        sock.close()
                    except Exception:
                        pass

        threading.Thread(target=watch, daemon=True).start()
        t.assign()

    def serve_agent(self, srv):
        log('agent listening 0.0.0.0:%d' % self.port)
        while True:
            c, _ = srv.accept()
            threading.Thread(target=self.handle_agent, args=(c,), daemon=True).start()

    def serve_public(self, tunnel, srv):
        log('public %s listening 0.0.0.0:%d' % (tunnel.name, tunnel.public_port))
        while True:
            inbound, _ = srv.accept()
            try:
                inbound.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            except Exception:
                pass
            with tunnel.lock:
                if not tunnel.pool and not tunnel.agents:
                    try:
                        inbound.close()
                    except Exception:
                        pass
                    continue
                tunnel.waiting.append(inbound)

            def expire(s=inbound, t=tunnel):
                time.sleep(WAIT_TIMEOUT)
                dead = False
                with t.lock:
                    if s in t.waiting:
                        t.waiting.remove(s)
                        dead = True
                if dead:
                    try:
                        s.close()
                    except Exception:
                        pass

            threading.Thread(target=expire, daemon=True).start()
            tunnel.assign()

    @staticmethod
    def _bind(port, what):
        srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        srv.setsockopt(socket.SOL_SOCKET, socket.SO_EXCLUSIVEADDRUSE, 1)
        try:
            srv.bind(('0.0.0.0', port))
        except OSError as e:
            print('%s port %d busy (%s) — another instance holds it, exiting' % (what, port, e), flush=True)
            raise SystemExit(3)
        srv.listen(100)
        return srv

    def run(self):
        try:
            agent_sock = self._bind(self.port, 'agent')
            pub_socks = {}
            for t in self.tunnels.values():
                pub_socks[t.name] = self._bind(t.public_port, 'public ' + t.name)
        except SystemExit:
            raise
        except Exception as e:
            print('bind failed: ' + str(e), flush=True)
            raise SystemExit(3)
        threading.Thread(target=self.serve_agent, args=(agent_sock,), daemon=True).start()
        for t in self.tunnels.values():
            threading.Thread(target=self.serve_public, args=(t, pub_socks[t.name]), daemon=True).start()
        log('sara-tunnel-server up - tunnels=' + ','.join('%s:%d' % (t.name, t.public_port) for t in self.tunnels.values()))
        time.sleep(2)
        if not self._owns_ports():
            log('FATAL: ports not owned by pid %d — stale instance holds them, exiting' % os.getpid())
            os._exit(4)
        log('ports verified: owned by pid %d' % os.getpid())
        threading.Thread(target=self._own_watchdog, daemon=True).start()
        threading.Event().wait()

    def _owns_ports(self):
        try:
            import subprocess as _sp
            out = _sp.run(
                ['powershell', '-NoProfile', '-Command',
                 "Get-NetTCPConnection -State Listen -ErrorAction SilentlyContinue |"
                 " Where-Object { $_.LocalPort -eq %d %s } |"
                 " Select-Object -ExpandProperty OwningProcess" % (
                     self.port,
                     ''.join(' -or $_.LocalPort -eq %d' % t.public_port for t in self.tunnels.values()))],
                capture_output=True, text=True, errors='replace', timeout=25)
            owners = set()
            for line in (out.stdout or '').splitlines():
                line = line.strip()
                if line.isdigit():
                    owners.add(int(line))
            if not owners:
                return False
            return owners == {os.getpid()}
        except Exception:
            return True

    def _own_watchdog(self):
        born = time.monotonic()
        empty_since = None
        while True:
            time.sleep(30)
            try:
                if not self._owns_ports():
                    log('FATAL: lost port ownership — exiting')
                    os._exit(4)
                nagents = 0
                for t in self.tunnels.values():
                    with t.lock:
                        nagents += len(t.agents)
                now = time.monotonic()
                if nagents == 0:
                    if now - born > 90:
                        if empty_since is None:
                            empty_since = now
                        elif now - empty_since > 180:
                            log('FATAL: no agents for 3 min — exiting')
                            os._exit(7)
                    else:
                        empty_since = None
                else:
                    empty_since = None
            except SystemExit:
                raise
            except Exception:
                pass


def singleton_or_exit():
    lock = os.path.join(os.path.dirname(os.path.abspath(__file__)), '.tunnel-server.lock')
    try:
        fd = os.open(lock, os.O_CREAT | os.O_EXCL | os.O_WRONLY)
        with os.fdopen(fd, 'w') as f:
            f.write(json.dumps({'pid': os.getpid(), 'at': time.time()}))
        return
    except FileExistsError:
        pass
    except Exception:
        return
    try:
        with open(lock, encoding='utf8') as f:
            d = json.load(f)
        if time.time() - float(d.get('at', 0)) < 300:
            print('another sara-tunnel-server is already starting/running — exiting')
            raise SystemExit(5)
    except SystemExit:
        raise
    except Exception:
        pass
    try:
        with open(lock, 'w', encoding='utf8') as f:
            json.dump({'pid': os.getpid(), 'at': time.time()}, f)
    except Exception:
        pass


def main():
    singleton_or_exit()
    ap = argparse.ArgumentParser()
    ap.add_argument('--port', type=int, default=4100)
    ap.add_argument('--secret', required=True)
    ap.add_argument('--tunnel', action='append', default=[])
    a = ap.parse_args()
    tunnels = []
    for t in a.tunnel:
        parts = str(t).split(':')
        if len(parts) != 2 or not parts[0] or not parts[1].isdigit():
            print('bad --tunnel, want name:publicPort, got: ' + t)
            raise SystemExit(2)
        tunnels.append((parts[0], int(parts[1])))
    if not tunnels:
        print('missing --tunnel <name:publicPort>')
        raise SystemExit(2)
    for p in [a.port] + [t[1] for t in tunnels]:
        try:
            s = socket.create_connection(('127.0.0.1', p), timeout=3)
            try:
                s.close()
            except Exception:
                pass
            print('port %d already held — another instance is running, exiting' % p)
            raise SystemExit(6)
        except SystemExit:
            raise
        except Exception:
            pass
    Server(a.port, a.secret, tunnels).run()


if __name__ == '__main__':
    main()
