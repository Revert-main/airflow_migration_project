"""Insert the plugin_api scan result into the opencode section of the backlog.

Target: F:/Users/User/airflow_migration_project/infinity_memory/INTERRUPT_RECAP.md
Section 1 ("work left") gets a new subsection F, placed right before the
"## 2" divider. A copy of the original is written to the approved temp folder
first, never next to the source (data-loss rule).
"""

from pathlib import Path
import shutil
import time

REC = Path(r"F:\Users\User\airflow_migration_project\infinity_memory\INTERRUPT_RECAP.md")
BACKUP_DIR = Path(r"C:\Users\This-Project\AppData\Local\Temp\opencode\recap_backups")

SECTION = """### F. opencode / plugin_api - scan 2026-11-20 (measured)

Full report: `data/plugin_api_scan.md` - raw plugin dump: `data/plugin_api_scan.json`.

- **Works**: `GET /opencode-api/api/plugin` -> 200, 11207 B, **95 plugins** (94 builtin
  + 1 local `gk-hooks` at `C:\\Users\\This-Project\\.config\\opencode\\plugins\\gk-hooks`),
  0 inactive, 0 warp-shaped ids.
- **Blocked by auth**: gateway direct `GET :4096/api/plugin` -> 401 (Basic auth; password
  file `F:\\ProgramData\\whatisthis\\opencode-gateway.pw`, value never logged).
- **Dead**: portal legacy `GET /api/plugin` -> 404.
- **Skills read**: gateway 84 skills / 10 agents / 4 commands (`/opencode-api/api/skill`
  = 842502 B); portal `/api/skills` = 36 in `.gemini`, 0 in `.agents`, 0 stale;
  `WT_SKILLS` dir `F:\\Users\\User\\.config\\opencode\\skills` = 77 dirs.

Backlog items found by the scan:

1. `pages/opencode.html:453-468` - `API_MAP` advertises 7 portal paths that answer 404
   (`/api/info`, `/api/agent`, `/api/session`, `/api/mcp`, `/api/skill`, `/api/plugin`,
   `/api/provider`) plus `/api/config`, which answers 200 with the portal's own config
   instead of the gateway's. The `/opencode-api/*` column all answers 200.
2. `chocolate_server/server.cjs:800-844` - `LOCAL_MOUNTS` publishes six `/opencode-api/*`
   routes and omits `GET /opencode-api/api/{plugin,skill,mcp,provider,config}`, so the
   `/api` inventory page never lists the endpoint that works.
3. `gk-hooks` is the only non-builtin plugin and lives in the current profile
   (`C:\\Users\\This-Project\\...`) while config, project and gateway live on
   `F:\\Users\\User\\...` - a profile move drops it silently.
4. Three names for the served default model: `opencode.json:4` and `pages/control.html:155`
   say `space-bunny-free`, `chocolate_server/server.cjs:5852` pins `flint-40b-free`.

"""


def main() -> None:
    text = REC.read_text(encoding="utf-8")

    if "plugin_api - scan 2026-11-20" in text:
        print("ALREADY_PRESENT")
        return

    anchor = "## 2."
    i = text.find(anchor)
    if i == -1:
        print("ANCHOR_NOT_FOUND")
        raise SystemExit(1)

    # walk back to the start of the "---" divider that precedes section 2
    cut = text.rfind("---", 0, i)
    if cut == -1:
        cut = i
    # include the newline before it so the block starts on its own line
    while cut > 0 and text[cut - 1] in "\r\n":
        cut -= 1

    BACKUP_DIR.mkdir(parents=True, exist_ok=True)
    stamp = time.strftime("%Y%m%d-%H%M%S")
    backup = BACKUP_DIR / ("INTERRUPT_RECAP.before-plugin_api." + stamp + ".md")
    shutil.copy2(REC, backup)

    new_text = text[:cut] + "\n\n" + SECTION.rstrip() + "\n\n" + text[cut:]
    REC.write_text(new_text, encoding="utf-8", newline="")

    print("INSERTED")
    print("backup=" + str(backup))
    print("bytes_before=" + str(len(text)) + " bytes_after=" + str(len(new_text)))


if __name__ == "__main__":
    main()

# time: real 2026-12-16T04:04:05.947Z  |  warped 2026-12-16T04:04:30.178Z (+00:00:16.015)  |  5.0x  |  saved 16.015s  |  real 00:00:08.007  |  modelled 00:00:24.022  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
