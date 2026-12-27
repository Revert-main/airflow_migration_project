"""FTP server for the LAN + internet (owner-authorized 2026-12-16).

Design decisions (measured on THIS-DEKE):
- Credentials come from C:\\ProgramData\\whatisthis\\wt_index\\owner-credentials.json
  (ACL owner-only) instead of being hardcoded, so the owner can rotate one file.
- Serves F:\\ read-write: the airflow migration project, the knowledge base and
  the old-Windows data all live there - "ทุก port ทำงาน + ข้อมูลทุกอย่าง".
- Passive range 50000-50100 must be allowed by the firewall rule
  "LAN-open TCP ftp-passive" (see open_ports_all_machines.ps1).
- Runs as a plain user process via Scheduled Task "ftp-server" (ONSTART),
  no admin needed: Windows does not restrict ports <1024 like Unix does.
"""

from __future__ import annotations

import json
import logging
import sys
from pathlib import Path

from pyftpdlib.authorizers import DummyAuthorizer
from pyftpdlib.handlers import FTPHandler
from pyftpdlib.servers import FTPServer

CRED_PATH = Path(r"C:\ProgramData\whatisthis\wt_index\owner-credentials.json")
ROOT = r"F:\ "
BIND_IP = "0.0.0.0"
PORT = 21
PASSIVE_PORTS = range(50000, 50101)
LOG_PATH = Path(r"C:\Users\User\airflow_migration_project\logs\ftp_server.log")


def load_credentials() -> tuple[str, str]:
    data = json.loads(CRED_PATH.read_text(encoding="utf-8"))
    user = data.get("owner_id") or data.get("username")
    password = data.get("owner_password") or data.get("password")
    if not user or not password:
        raise SystemExit(f"missing credentials in {CRED_PATH}")
    return user, password


def main() -> int:
    LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
    logging.basicConfig(
        filename=str(LOG_PATH),
        level=logging.INFO,
        format="[%(asctime)s] %(levelname)s %(message)s",
    )

    user, password = load_credentials()

    authorizer = DummyAuthorizer()
    # perm mapping: "elradfmwMT" = full read/write (owner's own machine).
    authorizer.add_user(user, password, ROOT.rstrip(), perm="elradfmwMT")

    handler = FTPHandler
    handler.authorizer = authorizer
    handler.passive_ports = PASSIVE_PORTS
    handler.banner = "THIS-DEKE FTP ready."
    handler.timeout = 300

    server = FTPServer((BIND_IP, PORT), handler)
    logging.info("ftp listening on %s:%s root=%s user=%s", BIND_IP, PORT, ROOT, user)
    print(f"FTP listening on {BIND_IP}:{PORT}, root={ROOT}, user={user}", flush=True)
    server.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(main())
