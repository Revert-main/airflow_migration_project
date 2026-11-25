#!/usr/bin/env python3
"""Mint/remote shifts notification receiver (contract: POST /api/shifts/notify).

Deploy on Mint VM (or any host) to receive shift notifications dispatched by the
Windows portal. Minimal, dependency-free (stdlib only).

Contract (portal -> receiver):
  POST /api/shifts/notify
  Content-Type: application/json
  Body: shift notification event JSON (includes type/title/body/date/shift/kind,
        preview, url/portal_base/url_anchor, source/actor/agent/run_id, delivery hints)
Response: 2xx JSON {"ok":true,"accepted":true,...}

Run:
  python3 receiver.py --host 0.0.0.0 --port 80
  # or unprivileged port: --port 8080 (then set MINT_NOTIFY_URL=http://<mint>:8080 on portal)
Optional:
  --state-file /var/lib/shifts-receiver/recent.json
  --max-recent 100
  --token <shared-secret>   # if set, require header X-Shifts-Token: <secret>
"""
from __future__ import annotations
import argparse, json, os, sys, threading, time
from datetime import datetime, timezone
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.parse import urlparse

LOCK = threading.Lock()
RECENT = []
MAX_RECENT = 100
STATE_FILE = None
TOKEN = None

def now_iso():
    return datetime.now(timezone.utc).isoformat().replace('+00:00','Z')

def save_state():
    if not STATE_FILE: return
    try:
        os.makedirs(os.path.dirname(STATE_FILE) or '.', exist_ok=True)
        tmp = STATE_FILE + '.tmp'
        with open(tmp, 'w', encoding='utf-8') as f:
            json.dump({'updated_at': now_iso(), 'recent': RECENT[:MAX_RECENT]}, f, ensure_ascii=False, indent=2)
        os.replace(tmp, STATE_FILE)
    except Exception:
        pass

def load_state():
    global RECENT
    if not STATE_FILE or not os.path.exists(STATE_FILE): return
    try:
        with open(STATE_FILE, 'r', encoding='utf-8') as f:
            j = json.load(f)
        if isinstance(j, dict) and isinstance(j.get('recent'), list):
            RECENT = j['recent'][:MAX_RECENT]
    except Exception:
        pass

class Handler(BaseHTTPRequestHandler):
    server_version = 'MintShiftsReceiver/1.0'
    sys_version = ''

    def _cors(self):
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, X-Shifts-Token')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, OPTIONS')

    def _json(self, code, obj):
        raw = json.dumps(obj, ensure_ascii=False).encode('utf-8')
        self.send_response(code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(raw)))
        self._cors()
        self.end_headers()
        self.wfile.write(raw)

    def do_OPTIONS(self):
        self.send_response(204); self._cors(); self.end_headers()

    def do_GET(self):
        p = urlparse(self.path).path
        if p in ('/', '/health', '/api/shifts/health'):
            return self._json(200, {'ok': True, 'service': 'mint-shifts-receiver', 'time': now_iso(), 'recent': len(RECENT)})
        if p == '/api/shifts/notify/recent':
            with LOCK:
                return self._json(200, {'ok': True, 'recent': RECENT[:50]})
        return self._json(404, {'ok': False, 'error': 'not found', 'endpoints': ['POST /api/shifts/notify', 'GET /health', 'GET /api/shifts/notify/recent']})

    def do_POST(self):
        p = urlparse(self.path).path
        if p not in ('/api/shifts/notify', '/notify'):
            return self._json(404, {'ok': False, 'error': 'not found', 'expected': 'POST /api/shifts/notify'})
        if TOKEN and self.headers.get('X-Shifts-Token') != TOKEN:
            return self._json(403, {'ok': False, 'error': 'forbidden'})
        try:
            n = int(self.headers.get('Content-Length') or 0)
            raw = self.rfile.read(min(n, 256*1024)) if n else b'{}'
            evt = json.loads(raw.decode('utf-8', 'replace') or '{}')
            if not isinstance(evt, dict): evt = {'body': str(evt)}
        except Exception as e:
            return self._json(400, {'ok': False, 'error': 'bad json: %s' % e})
        evt = dict(evt)
        evt['received_at'] = now_iso()
        evt['receiver'] = 'mint-shifts-receiver'
        with LOCK:
            RECENT.insert(0, evt)
            del RECENT[MAX_RECENT:]
            save_state()
        # Optional: desktop notify on Mint (best-effort, no hard dependency)
        try:
            title = str(evt.get('title') or evt.get('type') or 'Shift notification')[:120]
            body = str(evt.get('body') or evt.get('preview') or '')[:240]
            url = str(evt.get('url') or '')
            msg = (body + ('\n' + url if url else '')).strip()
            if os.environ.get('DISPLAY') or os.environ.get('WAYLAND_DISPLAY'):
                import subprocess
                subprocess.Popen(['notify-send', title, msg], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
        except Exception:
            pass
        return self._json(200, {'ok': True, 'accepted': True, 'receiver': 'mint-shifts-receiver', 'path': '/api/shifts/notify', 'received_at': evt['received_at']})

    def log_message(self, fmt, *args):
        sys.stderr.write('[%s] %s\n' % (now_iso(), fmt % args))


def main():
    global MAX_RECENT, STATE_FILE, TOKEN
    ap = argparse.ArgumentParser()
    ap.add_argument('--host', default='0.0.0.0')
    ap.add_argument('--port', type=int, default=8080)
    ap.add_argument('--state-file', default='')
    ap.add_argument('--max-recent', type=int, default=100)
    ap.add_argument('--token', default=os.environ.get('SHIFTS_RECEIVER_TOKEN',''))
    a = ap.parse_args()
    MAX_RECENT = max(10, min(1000, a.max_recent))
    STATE_FILE = a.state_file or None
    TOKEN = a.token or None
    load_state()
    httpd = ThreadingHTTPServer((a.host, a.port), Handler)
    print('[mint-shifts-receiver] listening on http://%s:%s/api/shifts/notify token=%s state=%s' % (a.host, a.port, 'set' if TOKEN else 'none', STATE_FILE or 'memory'))
    httpd.serve_forever()

if __name__ == '__main__':
    main()
