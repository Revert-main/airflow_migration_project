#!/bin/bash
# Is WSL's netns shared with Windows (mirrored) or separate (NAT)?
# If shared, binding 0.0.0.0:<windows-only port> from WSL must fail EADDRINUSE.
set -u
echo "== bind 0.0.0.0:80 (Windows portal holds :80) =="
python3 - <<'EOF'
import socket
for port in (80, 8090, 9):
    s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    s.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    try:
        s.bind(('0.0.0.0', port))
        s.listen(1)
        print(f"  port {port}: BIND OK (netns separate from Windows)")
    except OSError as e:
        print(f"  port {port}: {e} (shared with Windows listener?)")
    finally:
        s.close()
EOF
echo "== wsl networking mode =="
cat /etc/wsl.conf 2>/dev/null | sed -n '/network/,+3p' || echo "  no network section"
echo "== windows side wslconfig networkMode =="
grep -iE 'networkingMode|firewall|dnsTunneling' /mnt/c/Users/User/.wslconfig 2>/dev/null || echo "  not set in .wslconfig (default NAT unless global)"
echo "== wsl global settings =="
cat /mnt/c/Users/User/.wsl/wslconfig 2>/dev/null || echo "  no global wslconfig"
