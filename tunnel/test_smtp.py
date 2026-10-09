#!/usr/bin/env python3
"""test_smtp.py — full SMTP transaction through the tunnel public port (x3 concurrent).
usage: python test_smtp.py [host] [port]   (defaults 127.0.0.1 4125)
exit 0 = 220/EHLO/MAIL/RCPT/DATA/250/QUIT all OK on every connection.
"""

import socket
import sys
import threading

HOST = sys.argv[1] if len(sys.argv) > 1 else '127.0.0.1'
PORT = int(sys.argv[2]) if len(sys.argv) > 2 else 4125


def run_one(idx, results):
    out = []
    ok = False
    s = socket.create_connection((HOST, PORT), timeout=20)
    s.settimeout(20)
    buf = b''

    def send(cmd):
        out.append('C: ' + cmd.replace('\r\n', '\\r\\n'))
        s.sendall((cmd + '\r\n').encode())

    def read_reply():
        nonlocal buf
        while True:
            i = buf.find(b'\n')
            if i < 0:
                d = s.recv(4096)
                if not d:
                    raise ConnectionError('closed')
                buf += d
                continue
            line = buf[:i].decode('utf8', 'replace').rstrip('\r')
            buf = buf[i + 1:]
            if not line:
                continue
            out.append('S: ' + line)
            if len(line) >= 4 and line[3] == '-' and line[:3].isdigit():
                continue  # multiline, keep reading
            return line

    try:
        if not read_reply().startswith('220'):
            raise RuntimeError('no banner')
        send('EHLO tunnel-test')
        if not read_reply().startswith('250'):
            raise RuntimeError('EHLO failed')
        send('MAIL FROM:<tunnel@sara.local>')
        if not read_reply().startswith('250'):
            raise RuntimeError('MAIL failed')
        send('RCPT TO:<tunnel-loopback@sara.local>')
        if not read_reply().startswith('250'):
            raise RuntimeError('RCPT failed')
        send('DATA')
        if not read_reply().startswith('354'):
            raise RuntimeError('DATA failed')
        send('Subject: tunnel loopback test\r\nFrom: tunnel@sara.local\r\n'
             'To: tunnel-loopback@sara.local\r\n\r\ntunnel ok (py)\r\n.')
        if not read_reply().startswith('250'):
            raise RuntimeError('queue failed')
        send('QUIT')
        read_reply()
        ok = True
    except Exception as e:
        out.append('ERR ' + str(e))
    finally:
        try:
            s.close()
        except Exception:
            pass
    results[idx] = (ok, out)


def main():
    results = [None, None, None]
    threads = [threading.Thread(target=run_one, args=(i, results)) for i in range(3)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(30)
    allok = True
    for i, r in enumerate(results):
        ok, out = r if r else (False, ['NO RESULT'])
        print('--- conn %d %s ---' % (i + 1, 'OK' if ok else 'FAIL'))
        for line in out:
            print('  ' + line)
        allok = allok and ok
    print('TUNNEL_SMTP_ALL_OK' if allok else 'TUNNEL_SMTP_FAIL')
    raise SystemExit(0 if allok else 1)


if __name__ == '__main__':
    main()
