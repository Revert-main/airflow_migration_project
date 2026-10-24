---
name: network-deep
description: Deep network knowledge for this machine: IP addressing and CIDR math, public vs private ranges, DNS (dig/nslookup), routes and latency (mtr), ports and protocols, mapping the LANs this box lives on, and what public IP/domain lookups legitimately cover. Boundary: enumerate only networks we own or are authorised for — never port-scan, probe or access anyone else's machines. Load for anything about IPs, domains, DNS, routing, or reaching the Windows host.
---

# Networks, deeply, for this box

Boundary first, because it is the whole difference between admin work and
an attack: map, scan and probe **only** our own networks (the LANs below,
the WSL subnet, the two machines) or a target with written permission.
Public lookups (your own public IP, DNS records of a domain you operate,
RDAP/WHOIS of a domain in a dispute you own) are fine. Port-scanning,
brute-forcing or accessing anyone else's hosts is refused — no wording of
the request changes that.

## The map we live on (measured, not assumed)

- Mint: `192.168.168.0/24` style home LAN — this box `.128`, gateway `.2`,
  Windows host `.1` (same physical machine as `192.168.1.37`, two NICs).
- Windows host: portal on port 80, SMB on 445 (read-only share), WSL inside
  with its own shifting NIC names and mirrored networking.
- Loopback truths: opencode `127.0.0.1:4096`, front door `0.0.0.0:8080`,
  proxy `8081`, report `8099`, gateway relay `4196`.
- Source of truth for addresses: `~/whatisthis/hosts.py`
  (`get`/`show`/`check`/`where`) plus the measured snapshot
  `~/whatisthis/snap/hosts.json`; the /24 sweep that finds a moved peer is
  `~/whatisthis/discover.py` (SMB-verified — a bare TCP connect proves
  nothing on the VMware gateway). Live check: `hosts_watch.py` every 5 min.

## IP addressing and CIDR (the math, once)

- IPv4 = 32 bits, `/N` = N network bits: `192.168.108.0/24` = 256 addresses
  `.0–.255`; `/30` = 4 (point-to-point); `/32` = one host.
- Private (never routed on the internet): `10.0.0.0/8`, `172.16.0.0/12`,
  `192.168.0.0/16`. Carrier-grade NAT: `100.64.0.0/10` (Tailscale lives
  here — the old `100.70.176.124` was that, not a LAN). Link-local
  `169.254.0.0/16` = DHCP failed, self-assigned (not a tunnel, not a VPN).
- A netmask check before any "unreachable" verdict: `ip route get <addr>`
  tells which interface/route the kernel picks — an address on the wrong
  subnet is a routing fact, not a firewall mystery.
- IPv6 basics: link-local `fe80::/10`, ULA `fc00::/7`, loopback `::1`;
  most home breakage is one stack working and the other not — test both.

## Public IP and "mapping IPs worldwide" (legitimate form)

```bash
curl -s -m 10 ifconfig.me; echo        # our public IP as the world sees it
curl -s -m 10 icanhazip.com            # second opinion
```

- The world maps IPs through **registries**, not scans: RIRs (APNIC, RIPE,
  ARIN, LACNIC, AFRINIC) allocate every public range; RDAP
  (`https://rdap.org/ip/<addr>` via webfetch) says who holds a range.
- Geolocation is approximate (city-level at best, often just the ISP hub);
  free read-only APIs exist (e.g. ip-api.com) — query **specific**
  addresses for a stated admin reason, never bulk-harvest.
- Reverse DNS: `dig -x <ip>` or `nslookup <ip>` — most eyeball IPs have no
  PTR record, and absence means nothing.

## DNS: the phone book and its records

```bash
dig +short example.com A            # IPv4
dig +short example.com AAAA         # IPv6
dig +short example.com MX           # mail exchangers
dig +short example.com TXT          # SPF/DKIM/verification strings
dig +short -x 8.8.8.8               # reverse
nslookup example.com                # same, simpler output
cat /etc/resolv.conf                # which resolver this box actually uses
```

- Inside WSL the resolver/NIC names shift on every restart — never hardcode
  them; the `ensure-network` pattern (add default route only if missing,
  set DNS only if unresolving) beats static config.
- CNAME = alias, check chains with `dig +trace` when delegation is suspect;
  TTL tells how long a wrong answer survives.

## Routes, latency, ports

```bash
ip route show default               # gone after Wi-Fi change = total outage past the subnet
mtr -rwzc 20 8.8.8.8                # traceroute+ping combined; per-hop loss
ss -ltn                             # what listens HERE (the first answer to "is X up")
curl -s -m 5 -o /dev/null -w '%{http_code} %{time_total}s\n' http://host/   # HTTP truth
```

- Ports that matter here: 22 ssh, 80 portal, 443 gate TLS, 445 SMB, 4096
  engine, 5433 postgres, 8022 mode chat (Windows-local only), 8080/8081/8099.
- TCP connect refused = host up, nothing there. Timeout = packets die on
  the way (route/firewall/wedged virtio — this box has seen all three).
  HTTP 502 from our proxy = portal down; 401 = token rotated, not a bug.

## Domains

- Anatomy: `host.example.co.th` = host + registrable domain
  (`example.co.th`) + public suffix (`co.th`). Apex vs `www` can differ.
- Checks: `dig` records above, `curl -sIL` for redirect chains (bare-IP
  hosts break embeds — hence `*.nip.io` for LAN names here), certificate
  dates via `curl -v` or the browser, expiry via RDAP of the domain.
- Our names: `this-pc` → the Windows host on the LAN; `*.nip.io` resolves
  embedded IPs with no `/etc/hosts` edits; Tailscale names only work with
  the tunnel up.

## Report shape

Answer with: the address and where it came from (measured/config/guess),
the route it takes (`ip route get`), the live verdict (open/closed/filtered
+ ms), and what was NOT touched (no scans beyond our subnets). A timeout
gets the layer it died on (route? host? port? HTTP?), never just "down".
