# What this session learned

> Written by the agent, for whoever reads this next — which may be the same
> agent with no memory of writing it. Everything here was measured on
> 2026-10-08 on this box. Nothing here is a plan; it is what happened.

## The one idea the whole system is built on

**This is a computer, not a server.** It moves between networks, so its address
changes and the other machine's address changes independently. Every design
decision follows from that:

| because | so |
|---|---|
| the address moves | it is **measured every cycle**, never written into a caller |
| names can lie | a peer is accepted only when it **proves it answers** |
| a value can be stale | the declared file is a **fallback**, not the truth |
| a guess can be wrong | a candidate that cannot be reached costs one probe |

The rule that mattered most: **when measurement is impossible, say so.** Twice
today a step quietly used a stale address while reporting that it had measured
one. A silent fallback is worse than a visible failure, because it looks like
success.

## Measured, not assumed

| | measured today |
|---|---|
| this box | Ubuntu 26.04.1 LTS, kernel 7.0.0-38, `ubuntu-VMware20-1`, `172.25.222.248/20` |
| its only network interface | `ens160`, driver `e1000e`, VMware guest tools active |
| runtime | Python 3.14.4, Node 22.22.1, Thiscode 1.18.35 |
| interpreters | `/usr/bin/python3` has **no** smbclient; `~/.venvs/smb/bin/python` does |
| the peer, today | moved 172.25.208.1 → 100.70.176.124 → back, and the system followed each time |
| SMB | 445 open, 163 entries, verified by an authenticated listing |
| Airflow | 855 runs read; 86 failures across 7 causes |
| VPN | **no VPN interface on this box at all** — only `ens160` |

## The root cause of every Airflow failure

```
windows_portal=unreachable      :80   not listening
windows_airflow=unreachable     :8091 not listening
```

71 of the 86 failures are this one thing, still firing. It cannot be fixed from
here: the portal is on a Windows host with no mount, no ssh, and a read-only
share. **The work done here makes it impossible to miss; it does not fix it.**

## Defects that actually happened, and what now stops them

All ten are in `selftest.py`, which is the **first step of every DAG cycle**.

| what happened | what now catches it |
|---|---|
| `setup()` called the grandparent class, so `wfile` never existed — **the whole backend on :8099 was dead for twenty minutes and nothing noticed** | a real HTTP request to `/api/health` |
| every page fetched a URL that returned nothing, for the same reason | every URL every page fetches is fetched |
| `/flow` 404 while `flow.html` sat in the same folder | the clean-route check |
| a single-threaded server could not answer its own probe | the ThreadingMixIn check |
| `sara_pages` handlers took the query dict as their own argument | the first-positional check |
| `/api/origins` probed `/ops.json`, which blocks on Windows for 25 s | the page-fetches check, and the 90 s budget |
| `discover` ran under an interpreter with no smbclient and fell back silently | the unverifiable-discovery check |
| smbclient was given an `smb://` URL whose host was an IP literal | the UNC check |
| `versions.py` opened `~/...` literally, so the graph came out empty | the expanduser check |
| `--impact hosts` compared a module name to a filename | the stem check |

Three of those checks failed the first time they ran **because the check was
wrong, not the code.** A check that cannot fail for the right reason is worse
than none, and two of the three were tightened rather than the code changed.

## What is decided and what is measured

| kind | where | consequence of losing it |
|---|---|---|
| measured | `snap/*.json`, rewritten every cycle | one cycle, nothing more |
| decided | `hosts.json`, `pages.json`, `edges.json` | **behaviour changes** |

Addresses are not in the second kind. That is the whole point.

## What a person has to do

```
sudo loginctl enable-linger ubuntu     # once, root. Linger=no today.
```

Without it, after a reboot none of the four units start until someone logs in.
This is the single thing standing between this box and running unattended.

Then: start the Windows services. That is the actual fix for the 86 failures.

## Known incomplete, on purpose left visible

- `sara_pages.py` does not provide `CSS`, `JS` or `api()`, which
  `airflowview.py` imports and `whatisthis_web.py` calls. `/airflow`, `/hub`
  and `/winfiles` answer 500 because of it. Recovering the module from its call
  sites got the address and the routes and missed the shared assets.
- The tools span `~/whatisthis/` and `~/`; 41 dependency edges cross that
  boundary and several modules add both to `sys.path`.
- `machine.md` describes the **Windows** host and was headed as if it were
  local. Fixed in place, but it is the second time this class of mistake has
  cost a day: a note about one machine read as a note about another.
- `~/archive/restored-2026-10-07/` is the pre-edit state of the recovered
  tools. Nothing runs from it.