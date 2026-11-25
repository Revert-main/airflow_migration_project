Every bare filename that appears in these notes was located on a real filesystem on
2026-10-08, rather than assumed from the fact that it was mentioned here. 39 distinct
names: 15 on Windows, 13 already present in the restored VM copy, 8 that existed only on
the retired disk and were copied into the durable location, and 3 that are not files at
all. The 8 old-disk-only files are now the copy in /home/ubuntu/restored-2026-10-07;
edits must be made there, because the old disk is still not in /etc/fstab.

### On Windows, F:\Users\User\airflow_migration_project
| name | where it was found |
|---|---|
| analyse_work.js | data\ |
| audit_kb.js | data\ |
| audit_mcp.js | data\ |
| botphotal.js | pages\ |
| chocolate_server | server.cjs, truth\index.cjs, runner\index.cjs |
| choco_bridge_ledger.json | infinity_memory\ |
| deferred.json | infinity_memory\ |
| infinity_memory | work_summary.json, signed.json, choco_bridge_ledger.json |
| runner\index.cjs | chocolate_server\ |
| safety_net.js | data\ |
| server.cjs | chocolate_server\ |
| signed.json | infinity_memory\ |
| truth\index.cjs | chocolate_server\ |
| verify_botphotal_ui.cjs | data\ |
| w.html | pages\ |

### In the restored VM copy, /home/ubuntu/restored-2026-10-07
These 13 were already on the VM. photalbridge.py, gate.py, opencode.service, setup_agent.py,
start_botphotal.sh, stop_botphotal.sh, watchdog.sh and whatisthis_web.py are also present in
/home/ubuntu/.config/systemd/user and elsewhere, so the working copies are the ones the
services load, not the restored ones. photalbridge.py, setup_agent.py, start_botphotal.sh,
stop_botphotal.sh, watchdog.sh, whatisthis_web.py, gate.py, opencode.service, restart_choco.ps1,
restore_vm.ps1, run_portal.ps1, where_this_is.md, where-this-is.md, verify.sh,
verify_no_secrets.ps1, whatisthis.md and chocolate_server are all present on Windows.

### Old disk only, now copied into the durable location
| name | copied to |
|---|---|
| choco_bridge_ledger.json | restored-2026-10-07/infinity_memory/ |
| index.ps1 | restored-2026-10-07/memory/scripts/ |
| localhtml_report.py | restored-2026-10-07/ |
| portal_proxy.py | restored-2026-10-07/ |
| test_botphotal.py | restored-2026-10-07/ |
| truth.js | restored-2026-10-07/memory/ |
| verify_no_secrets.ps1 | restored-2026-10-07/memory/scripts/ |
| verify_secrets.ps1 | restored-2026-10-07/memory/scripts/ |

### Not files
| name | what it actually is |
|---|---|
| choco bridge ledger | the ledger file, written in prose rather than as a filename |
| opencode.db | a SQLite database, reached only through its full path |
| ngrok tunnel | the ngrok process and its scheduled task, not a file |

A name in these notes is never evidence that a file exists. Only the table above is,
because every row was produced by listing a directory or stat-ing a path.

<!-- time: real 2026-10-26T15:11:19.646Z  |  warped 2026-10-26T15:13:04.188Z (+00:01:44.542)  |  5.0x  |  saved 104.542s  |  real 00:00:52.270  |  modelled 00:02:36.812  |  timesession: saved by the session that wrote it -->
