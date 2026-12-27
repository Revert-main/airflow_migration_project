# Network Stability — Mint <-> Windows <-> WSL (localfree)

## Topology
- Windows host Wi-Fi IP : 192.168.1.23
- WSL (Ubuntu 26.04) IP : 192.168.1.23 (VirtioProxy mirrors localhost)
- Mint VM               : 192.168.196.128 (VMware VMnet8, host 192.168.196.1)
- Internet gateway      : 192.168.1.1

## What was fixed (one-time, persistent)
1. Windows IP forwarding enabled (registry IPEnableRouter=1; Wi-Fi + VMware VMnet8 forwarding=Enabled) + persistent route 192.168.108.0/24 -> 192.168.1.23 (stale: subnet moved to 192.168.196.0/24 on 2026-12-24; route no longer in the live table).
2. WSL portproxy on localhost -> mint (stable, no routing dependency):
   | localhost port | -> mint | service |
   |---|---|---|
   | 2222  | 22   | SSH |
   | 10080 | 80   | portal |
   | 14096 | 4096 | opencode |
   | 18080 | 8080 | http |
   | 18091 | 8091 | airflow api |
   | 18092 | 8092 | localsync |
   | 18443 | 8443 | https |
3. ensure-network.service (enabled, runs at boot as root) self-heals: default route, DNS, and mint reachability check via localhost:10080.
4. portproxy rules are stored in the Windows registry and re-applied by iphlpsvc (Automatic) at boot.

## How to use from WSL
- mint portal   : http://127.0.0.1:10080
- mint airflow  : http://127.0.0.1:18091
- mint localsync: http://127.0.0.1:18092
- mint ssh      : ssh -p 2222 user@127.0.0.1

## Stability guarantees
- No manual route/DNS tweaking needed: ensure-network.service repairs at boot.
- No subnet routing needed: localhost portproxy works regardless of WSL routing table.
- Persistent across reboots: registry (portproxy) + systemd service (ensure-network).
- iphlpsvc is Automatic and Running.

## If mint is unreachable
1. Check iphlpsvc: Get-Service iphlpsvc
2. Re-apply portproxy: run enable_fwd.ps1 / portproxy.ps1 (in temp) as admin.
3. Check ensure-network: systemctl status ensure-network.service; journalctl -u ensure-network.service
4. Re-run: sudo /usr/local/bin/ensure-network.sh (as root) or `wsl -u root --exec bash /usr/local/bin/ensure-network.sh`
