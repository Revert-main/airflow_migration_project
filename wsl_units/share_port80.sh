#!/usr/bin/env bash
# Shares the Windows chocolate portal (127.0.0.1:80 on the host) into Ubuntu as
# its own localhost:80, so `curl localhost:80` works inside the distro.
#
# Why this is needed at all. .wslconfig sets networkingMode=VirtioProxy, which
# publishes a WSL listener OUT to Windows but does NOT make the two loopbacks
# the same. Inside Ubuntu, localhost:80 is Ubuntu's own loopback, where nothing
# is listening. The host side needs no change: chocolate_server/server.cjs binds
# app.listen(PORT) with no host argument, i.e. 0.0.0.0, so the port is already
# reachable at the host IP. This only has to give Ubuntu a way to say "localhost".
#
# The host IP is probed at start, never hardcoded -- under VirtioProxy it
# changes every time the VM restarts, and a cached address is a bridge that
# silently forwards to nothing. resolv.conf alone is NOT trusted any more:
# this distro hands back the systemd-resolved stub (127.0.0.53), and the old
# version forwarded to the stub. host_ip() below tries the default route's
# source address, the gateway, the nameserver and loopback, and keeps the
# first candidate that actually answers on $PORT.
#
# socat is used when present because it is the well-understood tool for this;
# otherwise the Python fallback runs, since Python3 is already required by
# Airflow in this distro and is therefore a safe thing to assume.
set -uo pipefail

PORT="${SHARE_PORT:-80}"
HEALTH_PATH="${SHARE_HEALTH_PATH:-/tools/health}"

host_ip() {
    # Probe, don't trust: the first candidate that answers on $PORT wins.
    # $SHARE_HOST_IP overrides. The systemd-resolved stub 127.0.0.53 is
    # skipped -- it is this guest's own stub listener, never the host.
    # Trim the CR because WSL hands resolv.conf back CRLF-formatted.
    local cand src gw ns
    src=$(ip route get 1.1.1.1 2>/dev/null | awk '{for(i=1;i<=NF;i++) if($i=="src") print $(i+1)}')
    gw=$(ip route show default 2>/dev/null | awk '{print $3; exit}')
    ns=$(awk '/^nameserver/ { print $2; exit }' /etc/resolv.conf | tr -d '\r')
    for cand in ${SHARE_HOST_IP:-} "$src" "$gw" "$ns" 127.0.0.1; do
        [ -n "$cand" ] || continue
        case "$cand" in 127.0.0.53) continue;; esac
        if timeout 3 bash -c "cat < /dev/null > /dev/tcp/${cand}/${PORT}" 2>/dev/null; then
            echo "$cand"
            return 0
        fi
    done
    # Nothing answered yet (the portal may boot later): fall back to the most
    # likely host address so the bridge still starts and works once it is up.
    echo "${SHARE_HOST_IP:-$src}"
}

forward_socat() {
    exec socat "TCP-LISTEN:${PORT},fork,reuseaddr,bind=127.0.0.1" "TCP:${1}:${PORT}"
}

forward_python() {
    exec python3 - "$1" "$PORT" "$HEALTH_PATH" <<'PY'
import socket, sys, threading

host, port, health = sys.argv[1], int(sys.argv[2]), sys.argv[3]

def pump(src, dst):
    try:
        while True:
            data = src.recv(65536)
            if not data:
                break
            dst.sendall(data)
    except OSError:
        pass
    finally:
        for s in (src, dst):
            try:
                s.shutdown(socket.SHUT_RDWR)
            except OSError:
                pass
            s.close()

def handle(client):
    try:
        upstream = socket.create_connection((host, port), timeout=10)
    except OSError as e:
        sys.stderr.write(f"upstream {host}:{port} refused: {e}\n")
        sys.stderr.flush()
        client.close()
        return
    threading.Thread(target=pump, args=(client, upstream), daemon=True).start()
    pump(upstream, client)

srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
srv.bind(("127.0.0.1", port))
srv.listen(128)
sys.stderr.write(f"serving 127.0.0.1:{port} -> {host}:{port} (health {health})\n")
sys.stderr.flush()

while True:
    conn, _ = srv.accept()
    threading.Thread(target=handle, args=(conn,), daemon=True).start()
PY
}

IP="$(host_ip)"
if [ -z "${IP}" ]; then
    echo "no nameserver in /etc/resolv.conf -- cannot find the Windows host IP" >&2
    exit 1
fi

# A wrong IP is the failure mode worth catching up front: the bridge would sit
# there accepting connections and returning nothing, which looks alive.
if ! timeout 5 bash -c "cat < /dev/null > /dev/tcp/${IP}/${PORT}" 2>/dev/null; then
    echo "warning: nothing is listening on ${IP}:${PORT} on the Windows side." >&2
    echo "         start the portal first: powershell -c '.\\start_all.ps1'" >&2
    echo "         still starting the bridge so it works once the portal is up." >&2
fi

if command -v socat >/dev/null 2>&1; then
    forward_socat "$IP"
else
    forward_python "$IP"
fi