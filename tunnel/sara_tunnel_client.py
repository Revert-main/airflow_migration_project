#!/usr/bin/env python3
"""sara-tunnel-client.py — agent side of the SARA tunnel (runs behind NAT).

Dials OUTBOUND to the tunnel server, registers named tunnels, keeps a pool of
data channels open, and forwards each assigned stream to a local host:port.
Auto-reconnects with backoff. Idle pool channels are reaped and refilled so the
pool never goes stale. No accounts, no cards — one shared secret. Stdlib only.

Usage:
  python sara_tunnel_client.py --server 127.0.0.1:4100 --secret <secret> --tunnel smtp:127.0.0.1:25 [--pool 4]
"""

import argparse
import json
import socket
import threading
import time
import uuid

POOL_TOPUP_SECS = 15.0
SPARE_MAX_AGE = 30.0
PING_SECS = 20.0


def log(*args):
    print(time.strftime('%Y-%m-%dT%H:%M:%S'), *args, flush=True)


def pipe(a, b, on_close=None, label=''):
    done = threading.Event()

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
            if on_close and not done.is_set():
                done.set()
                try:
                    on_close()
                except Exception:
                    pass

    t1 = threading.Thread(target=pump, args=(a, b), daemon=True)
    t2 = threading.Thread(target=pump, args=(b, a), daemon=True)
    t1.start()
    t2.start()


class Client:
    def __init__(self, host, port, secret, tunnels, pool):
        self.host = host
        self.port = port
        self.secret = secret
        self.tunnels = tunnels  # list of dict(name=, host=, port=)
        self.pool = pool
        self.lock = threading.Lock()
        self.spares = {t['name']: [] for t in tunnels}  # name -> list of {'sock', 'at'}
        self.ctl = None
        self.backoff = 3.0

    def send_ctl(self, obj):
        try:
            if self.ctl:
                self.ctl.sendall((json.dumps(obj) + '\n').encode())
                return True
        except Exception:
            pass
        return False

    def open_stream(self, tunnel_name, reason='pool'):
        tw = next((t for t in self.tunnels if t['name'] == tunnel_name), None)
        if not tw:
            return
        try:
            sock = socket.create_connection((self.host, self.port), timeout=10)
            sock.settimeout(None)
        except Exception:
            return
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
            sock.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        except Exception:
            pass
        sock.settimeout(None)
        sid = uuid.uuid4().hex[:16]
        try:
            sock.sendall((json.dumps({'type': 'stream', 'id': sid, 'tunnel': tunnel_name}) + '\n').encode())
        except Exception:
            try:
                sock.close()
            except Exception:
                pass
            return
        try:
            local = socket.create_connection((tw['host'], tw['port']), timeout=10)
            local.settimeout(None)
        except Exception:
            try:
                sock.close()
            except Exception:
                pass
            return
        try:
            local.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except Exception:
            pass
        local.settimeout(None)
        with self.lock:
            self.spares[tunnel_name].append({'sock': sock, 'id': sid, 'at': time.monotonic()})

        def on_local_end():
            with self.lock:
                self.spares[tunnel_name] = [s for s in self.spares[tunnel_name] if s['sock'] is not sock]
            try:
                sock.close()
            except Exception:
                pass

        pipe(sock, local, on_close=on_local_end, label=sid)

    def reap_and_fill(self):
        now = time.monotonic()
        with self.lock:
            for name, lst in self.spares.items():
                fresh = []
                for s in lst:
                    if now - s['at'] > SPARE_MAX_AGE:
                        try:
                            s['sock'].close()
                        except Exception:
                            pass
                    else:
                        fresh.append(s)
                self.spares[name] = fresh
        for tw in self.tunnels:
            with self.lock:
                need = max(0, self.pool - len(self.spares[tw['name']]))
            for _ in range(need):
                self.open_stream(tw['name'])

    def forget_all_spares(self):
        with self.lock:
            for name, lst in self.spares.items():
                for s in lst:
                    try:
                        s['sock'].close()
                    except Exception:
                        pass
                self.spares[name] = []

    def forget_spares_by_ids(self, ids):
        want = set(str(i) for i in ids)
        with self.lock:
            for name, lst in self.spares.items():
                keep = []
                for s in lst:
                    if str(s.get('id')) in want:
                        continue  # stream is in use on the server side — do not close
                    keep.append(s)
                self.spares[name] = keep

    def run_once(self):
        ctl = socket.create_connection((self.host, self.port), timeout=10)
        ctl.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        try:
            ctl.setsockopt(socket.SOL_SOCKET, socket.SO_KEEPALIVE, 1)
        except Exception:
            pass
        self.ctl = ctl
        ctl.sendall((json.dumps({
            'type': 'register',
            'secret': self.secret,
            'tunnels': [t['name'] for t in self.tunnels],
            'pool': self.pool,
        }) + '\n').encode())
        f = ctl.makefile('rb')
        line = f.readline()
        if not line:
            raise ConnectionError('empty register reply')
        try:
            msg = json.loads(line.decode('utf8'))
        except Exception:
            raise ConnectionError('bad register reply')
        if not isinstance(msg, dict) or not msg.get('ok'):
            raise ConnectionError('register rejected: ' + str((msg or {}).get('error', '?')))
        log('registered tunnels=[' + ','.join(msg.get('tunnels', [])) + ']')
        self.backoff = 3.0
        self.reap_and_fill()

        stop = threading.Event()

        def pinger():
            while not stop.is_set():
                if stop.wait(PING_SECS):
                    break
                if not self.send_ctl({'type': 'ping'}):
                    break

        pt = threading.Thread(target=pinger, daemon=True)
        pt.start()
        try:
            ctl.settimeout(65.0)
            while True:
                line = f.readline()
                if not line:
                    break
                try:
                    m = json.loads(line.decode('utf8'))
                except Exception:
                    continue
                if not isinstance(m, dict):
                    continue
                if m.get('type') == 'need-stream' and m.get('tunnel'):
                    n = m.get('count', 1)
                    try:
                        n = max(1, min(int(n), 8))
                    except Exception:
                        n = 1
                    for _ in range(n):
                        self.open_stream(str(m.get('tunnel')), reason='need')
                elif m.get('type') == 'stream-used' and isinstance(m.get('ids'), list):
                    self.forget_spares_by_ids(m['ids'])
        finally:
            stop.set()
            try:
                f.close()
            except Exception:
                pass
            try:
                ctl.close()
            except Exception:
                pass
            self.ctl = None
            self.forget_all_spares()

    def run(self):
        log('sara-tunnel-client up - server=%s:%d - tunnels=%s' % (
            self.host, self.port,
            ','.join('%s->%s:%d' % (t['name'], t['host'], t['port']) for t in self.tunnels)))
        log('dialing %s:%d …' % (self.host, self.port))
        threading.Thread(target=self._topup_loop, daemon=True).start()
        while True:
            try:
                self.run_once()
            except Exception as e:
                log('control down (%s), retry in %.0fs' % (e, self.backoff))
            else:
                log('control down, retry in %.0fs' % self.backoff)
            time.sleep(self.backoff)
            self.backoff = min(self.backoff * 2, 30.0)

    def _topup_loop(self):
        while True:
            time.sleep(POOL_TOPUP_SECS)
            try:
                self.reap_and_fill()
            except Exception:
                pass


def singleton_or_exit():
    import os as _os
    import time as _time
    import json as _json
    lock = _os.path.join(_os.path.dirname(_os.path.abspath(__file__)), '.tunnel-client.lock')
    try:
        fd = _os.open(lock, _os.O_CREAT | _os.O_EXCL | _os.O_WRONLY)
        with _os.fdopen(fd, 'w') as f:
            f.write(_json.dumps({'pid': _os.getpid(), 'at': _time.time()}))
        return
    except FileExistsError:
        pass
    except Exception:
        return
    try:
        with open(lock, encoding='utf8') as f:
            d = _json.load(f)
        if _time.time() - float(d.get('at', 0)) < 300:
            print('another sara-tunnel-client is already starting/running — exiting')
            raise SystemExit(5)
    except SystemExit:
        raise
    except Exception:
        pass
    try:
        with open(lock, 'w', encoding='utf8') as f:
            _json.dump({'pid': _os.getpid(), 'at': _time.time()}, f)
    except Exception:
        pass


def main():
    singleton_or_exit()
    ap = argparse.ArgumentParser()
    ap.add_argument('--server', required=True)
    ap.add_argument('--secret', required=True)
    ap.add_argument('--tunnel', action='append', default=[])
    ap.add_argument('--pool', type=int, default=4)
    a = ap.parse_args()
    parts = str(a.server).split(':')
    if len(parts) != 2 or not parts[1].isdigit():
        print('bad --server, want host:port')
        raise SystemExit(2)
    tunnels = []
    for t in a.tunnel:
        p = str(t).split(':')
        if len(p) != 3 or not p[0] or not p[1] or not p[2].isdigit():
            print('bad --tunnel, want name:localHost:localPort, got: ' + t)
            raise SystemExit(2)
        tunnels.append({'name': p[0], 'host': p[1], 'port': int(p[2])})
    if not tunnels:
        print('missing --tunnel <name:localHost:localPort>')
        raise SystemExit(2)
    Client(parts[0], int(parts[1]), a.secret, tunnels,
           max(1, min(a.pool or 4, 16))).run()


if __name__ == '__main__':
    main()
