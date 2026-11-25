#!/usr/bin/env python3
"""LAN door for WSL code-server: 0.0.0.0:8095 -> 127.0.0.1:8090.

The old door was a netsh portproxy installed by restart_choco.ps1 from an
elevated scheduled task. That task is gone and this account is not an admin,
so the door is now an ordinary-user TCP relay. Raw bytes are relayed in both
directions, which preserves the WebSocket the VS Code workbench needs.

No authentication is added here: code-server owns authentication, and the
Windows firewall / LAN scope owns who can reach this port.
"""
import os
import socket
import threading
import datetime

LISTEN = ("0.0.0.0", 8095)
TARGET = ("127.0.0.1", 8090)
LOG = os.path.join(os.path.dirname(os.path.abspath(__file__)), "logs",
                   "code_server_8095_relay.log")


def note(message):
    line = "%s %s\n" % (datetime.datetime.now().isoformat(timespec="seconds"), message)
    try:
        os.makedirs(os.path.dirname(LOG), exist_ok=True)
        with open(LOG, "a", encoding="utf-8") as fh:
            fh.write(line)
    except OSError:
        pass
    print(line, end="", flush=True)


def pipe(src, dst):
    try:
        while True:
            data = src.recv(65536)
            if not data:
                break
            dst.sendall(data)
    except OSError:
        pass
    finally:
        try:
            dst.shutdown(socket.SHUT_WR)
        except OSError:
            pass


def handle(client, address):
    try:
        upstream = socket.create_connection(TARGET, timeout=5)
    except OSError as exc:
        note("upstream %s failed: %s" % (TARGET[1], exc))
        client.close()
        return
    upstream.settimeout(None)
    for sock in (client, upstream):
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass
    threading.Thread(target=pipe, args=(client, upstream), daemon=True).start()
    threading.Thread(target=pipe, args=(upstream, client), daemon=True).start()


def main():
    server = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    server.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        server.bind(LISTEN)
        server.listen(128)
    except OSError as exc:
        note("bind %s:%s failed: %s" % (LISTEN[0], LISTEN[1], exc))
        return 1
    note("listening %s:%s -> %s:%s" % (LISTEN[0], LISTEN[1], TARGET[0], TARGET[1]))
    while True:
        try:
            client, address = server.accept()
        except OSError as exc:
            note("accept failed: %s" % exc)
            return 1
        threading.Thread(target=handle, args=(client, address), daemon=True).start()


if __name__ == "__main__":
    raise SystemExit(main())
