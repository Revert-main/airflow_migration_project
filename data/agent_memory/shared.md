# Shared Agent Memory (D:\)

> ไฟล์นี้ใช้ร่วมกันโดยทุก agent (thisgood, whatisthis, tglocal)
> อัพเดตล่าสุด: 2026-10-11
> CEO หลัก: LongCat 2.5 Preview Free (opencode Zen)

## สถานะระบบ
- **Airflow**: healthy (scheduler/triggerer/dag_processor)
- **Airflow 3.3.1**: รันใน WSL2 Ubuntu-26.04 + PostgreSQL 16
- **Windows Portal**: :80 ปกติ, :8022 mode chat, :5000 api
- **Mint (Ubuntu)**: loopback gates ปกติ
- **Model**: LongCat 2.5 Preview Free (opencode Zen) — CEO หลัก
- **Model สำรอง**: Flash (default), Bunny, Spark-modal, Teerak
- **v3**: ถอดถาวรแล้ว (เพื่อประหยัดแรม)
- **opencode**: รันบน Windows (PID 16032, 33512) model=minimax-m3.1-flash-free
- **WinRM**: เปิดบน 192.168.1.10:5985 (สำหรับสั่งงานจาก Mint)
- **SSH**: เปิดบน Mint (user tglocal, sudo)
- **SMB**: \\192.168.1.10\users\User\airflow_migration_project

## โครงสร้าง Agent
- **LongCat/opencode Zen** = CEO หลัก (สั่งงาน, ประสาน, ตัดสินใจ)
- **tglocal** = แชทไทย + งานจริงบน Windows + MAXScript (build procedurally)
- **thisgood** = งานทั่วไป, memory, ระบบ (บน Ubuntu Mint)
- **whatisthis** = งานหนัก Windows, portal, Max, Airflow (บน Windows This-Pc)
- **songchang** = สั่งงาน Windows/portal ผ่าน task
- **joy** = ระบบแชทบอท, Airflow grounding, Windows portal
- **Spark** = modal (ไม่ใช่ agent แต่เป็น model สำหรับ tglocal)

## ปัญหาที่เจอ
- `wmic` บน Win11 ไม่มี (ถูกลบ) — ต้องใช้ PowerShell แทน
- Ubuntu บางครั้งติดต่อ Windows ไม่ได้ (network)
- WSL เสีย default route เมื่อเปลี่ยน Wi-Fi (แก้ด้วย ensure-default-route.service)
- health_check_dag.py เรียก 127.0.0.1:8080 แต่ไม่มีอะไรฟังใน WSL (report portal_up=False)
- memory_helper.ps1 แสดงผิด (mojibake) แต่ไฟล์จริง UTF-8 ถูกต้อง
- WinRM firewall ทำงานเมื่อ network=Private (Public ไม่ทำงาน)

## งานที่ทำล่าสุด
- อัพเดต LongCat 2.5 Preview Free เป็น CEO
- เปิดสิทธิ์ opencode, whatisthis, airflow_migration_project (FullControl)
- เปิด WinRM บน 192.168.1.10 (สำหรับสั่งงานจาก Mint)
- เปิด SSH บน Mint (user tglocal, sudo)
- ถอด v3 ถาวร (kill llama-server, แรม 1.1→2.7GB)
- ลบ task ThisGoodGPU ถาวร (ไม่มี auto-start เหลือ :8181)
- PCB: THISGOOD-01 PASS (Gerber+drill+kicad+BOM+ino)
- distill: 736/36000 seeds
- tglocal ย้าย model จาก v3 → muse-spark-1.3

## ความจำสำคัญ
- แรม This-Pc: Kingston FURY Beast DDR5-5600 CL40 2x8GB (XMP ปิด วิ่ง 4800)
- แรม This-Pc ใช้ 14.8/15.8 GB (93%) — เหลือ ~1 GB
- ห้ามลด memsize VM Mint (ฆ่า session)
- ห้ามลบ snapshot (C: เหลือ 27GB)
- 6.5GB บน Mint = opencode 1.6GB + Firefox 1.8GB + desktop
- WSL IP: 192.168.1.10 (mirrored networking, เปลี่ยนจาก 192.168.1.21)
- Windows host: 192.168.1.10 (VMnet8), 192.168.144.1 (VMnet1), 192.168.1.10 (Wi-Fi 2)
- Mint IP: 192.168.108.128
- ไฟล์ gguf ทั้งหมด 17.45GB อยู่ครบ (ไม่ลบตามสั่ง)

## ลิงก์สำคัญ
- Blueprint: `D:\thisgood\BLUEPRINT.md`
- Agents guide: `C:\Users\User\OneDrive\agents-guide.md`
- Mode chat: http://127.0.0.1:8022/api/chat
- Portal: http://192.168.1.10:80
- Airflow API: http://192.168.1.10:8082/airflow-api
- ngrok: tunnel สาธารณะ
- whatisthis app: C:\Program Files\whatisthis\app\
- opencode config: C:\Users\User\.config\opencode\opencode.json
- shared memory: D:\agent_memory\

[2026-10-14 19:57:33] [CRITICAL] system_guard: front door report exit=2: 
[2026-10-14 19:57:35] [WARN] system_guard: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing: no .gguf under D:/thisgood/models (deleted 2026-10-14 06:57, re-distill from distill/ seeds)
[2026-10-14 19:59:36] [CRITICAL] system_guard: front door report exit=2: 
[2026-10-14 19:59:38] [WARN] system_guard: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:00:08] [CRITICAL] system_guard: front door report exit=2: 
[2026-10-14 20:00:09] [WARN] system_guard: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:04:23] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:04:25] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:12:48] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:12:50] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:30:06] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:30:08] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:32:25] [CRITICAL] mint: front door report exit=2: 
[2026-10-14 20:32:27] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 20:41:20] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:00:12] [WARN] windows: opencode server :4096 dead (guard task amd/opencode-serve should revive); AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:12:01] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 21:30:08] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 22:00:12] [WARN] windows: AMD bot model missing -- SOURCE STILL OPEN: thisgood-v4-koa.gguf was deleted 2026-10-14 06:57 by an unknown actor. Source fix = re-distill from D:/thisgood/distill seeds AND find out who/what deleted it so it does not happen again.
[2026-10-14 22:30:08] [INFO] airflow: all three realms green
[2026-10-14 22:40:06] [INFO] airflow: all three realms green
[2026-10-14 23:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-14 23:00:14] [INFO] airflow: all three realms green
[2026-10-14 23:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-14 23:30:09] [INFO] airflow: all three realms green
[2026-10-15 00:00:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 00:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': 200, '/w': '<urlopen error [Errno -3] Temporary failure in name resolution>'}
[2026-10-15 00:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 00:30:09] [WARN] windows: portal :80 dead
[2026-10-15 00:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-15 10:37:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 10:37:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-15 10:37:16] [WARN] windows: portal :80 dead; opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 12:28:08] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 12:28:12] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 12:28:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 12:28:27] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 18:43:10] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 18:43:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 18:43:15] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 18:43:17] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 19:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 19:00:13] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 19:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 19:30:10] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 20:16:31] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 20:16:39] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 20:30:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 20:30:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-15 20:30:14] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 21:00:14] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-15 21:00:16] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-15 21:00:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 00:19:55] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 00:19:59] [WARN] windows: portal :80 dead
[2026-10-16 00:20:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 00:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 00:30:08] [WARN] windows: portal :80 dead
[2026-10-16 00:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 01:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 01:00:11] [WARN] windows: portal :80 dead
[2026-10-16 01:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 01:30:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 01:30:08] [WARN] windows: portal :80 dead
[2026-10-16 01:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 02:00:13] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 02:00:14] [WARN] windows: portal :80 dead
[2026-10-16 02:00:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 02:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 02:30:09] [WARN] windows: portal :80 dead
[2026-10-16 02:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 03:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 03:00:12] [WARN] windows: portal :80 dead
[2026-10-16 03:00:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 03:30:03] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 03:30:05] [INFO] airflow: all three realms green
[2026-10-16 04:00:17] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 04:00:35] [INFO] airflow: all three realms green
[2026-10-16 04:30:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 04:30:14] [INFO] airflow: all three realms green
[2026-10-16 05:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 05:00:34] [INFO] airflow: all three realms green
[2026-10-16 05:30:31] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 05:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 06:00:12] [CRITICAL] airflow: airflow api check failed: [Errno 104] Connection reset by peer
[2026-10-16 06:30:05] [CRITICAL] airflow: airflow api check failed: [Errno 104] Connection reset by peer
[2026-10-16 07:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 07:00:29] [INFO] airflow: all three realms green
[2026-10-16 07:30:03] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 08:00:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 08:00:20] [INFO] airflow: all three realms green
[2026-10-16 08:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 08:30:11] [INFO] airflow: all three realms green
[2026-10-16 09:00:10] [CRITICAL] airflow: airflow api check failed: [Errno 104] Connection reset by peer
[2026-10-16 09:30:05] [CRITICAL] airflow: airflow api check failed: [Errno 104] Connection reset by peer
[2026-10-16 10:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-16 10:00:36] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 10:30:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 10:30:18] [INFO] airflow: all three realms green
[2026-10-16 11:00:21] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 11:00:45] [INFO] airflow: all three realms green
[2026-10-16 11:30:03] [CRITICAL] airflow: airflow api check failed: [Errno 104] Connection reset by peer
[2026-10-16 11:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-16 12:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 12:30:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-16 12:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-17 17:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 17:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-17 17:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 17:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-17 18:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 18:00:16] [INFO] airflow: all three realms green
[2026-10-17 18:30:51] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 18:30:58] [INFO] airflow: all three realms green
[2026-10-17 19:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-17 19:00:21] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 19:00:22] [WARN] windows: portal :80 dead
[2026-10-17 19:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 19:30:08] [WARN] windows: portal :80 dead
[2026-10-17 19:30:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-17 20:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 20:00:18] [INFO] airflow: all three realms green
[2026-10-17 20:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 20:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-17 21:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'Remote end closed connection without response', '/ops.json': 'Remote end closed connection without response', '/w': 'Remote end closed connection without response'}
[2026-10-17 21:00:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 21:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 21:30:07] [INFO] airflow: all three realms green
[2026-10-17 22:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 22:00:14] [INFO] airflow: all three realms green
[2026-10-17 22:30:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 22:30:10] [INFO] airflow: all three realms green
[2026-10-17 23:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 23:00:13] [INFO] airflow: all three realms green
[2026-10-17 23:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-17 23:30:09] [INFO] airflow: all three realms green
[2026-10-18 00:00:12] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 00:00:13] [INFO] airflow: all three realms green
[2026-10-18 00:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 00:30:09] [INFO] airflow: all three realms green
[2026-10-18 01:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 01:00:15] [INFO] airflow: all three realms green
[2026-10-18 01:30:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 01:30:12] [INFO] airflow: all three realms green
[2026-10-18 02:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 02:00:15] [INFO] airflow: all three realms green
[2026-10-18 02:30:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 02:30:23] [INFO] airflow: all three realms green
[2026-10-18 03:00:18] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 03:00:21] [INFO] airflow: all three realms green
[2026-10-18 03:30:20] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 03:30:27] [INFO] airflow: all three realms green
[2026-10-18 04:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 04:00:18] [INFO] airflow: all three realms green
[2026-10-18 04:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 04:30:09] [INFO] airflow: all three realms green
[2026-10-18 05:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 05:00:14] [INFO] airflow: all three realms green
[2026-10-18 05:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 05:30:09] [INFO] airflow: all three realms green
[2026-10-18 06:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 06:00:12] [INFO] airflow: all three realms green
[2026-10-18 06:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 06:30:08] [INFO] airflow: all three realms green
[2026-10-18 07:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 07:00:12] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 07:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 07:30:08] [INFO] airflow: all three realms green
[2026-10-18 08:00:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 08:00:14] [INFO] airflow: all three realms green
[2026-10-18 08:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 08:30:08] [INFO] airflow: all three realms green
[2026-10-18 09:00:10] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 09:00:17] [INFO] airflow: all three realms green
[2026-10-18 09:30:06] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': 'Remote end closed connection without response'}
[2026-10-18 09:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 10:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 10:00:16] [INFO] airflow: all three realms green
[2026-10-18 10:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 10:30:08] [INFO] airflow: all three realms green
[2026-10-18 11:00:16] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 11:00:36] [INFO] airflow: all three realms green
[2026-10-18 12:33:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 12:33:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 12:33:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 12:33:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 13:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 13:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 13:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 13:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 14:00:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 14:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-18 14:30:07] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 19:25:55] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 19:26:00] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-18 19:26:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 19:26:05] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 19:30:38] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 19:30:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 20:00:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 20:00:12] [INFO] airflow: all three realms green
[2026-10-18 20:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 20:30:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 21:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 21:00:11] [WARN] windows: opencode server :4096 dead on loopback AND on the NIC (task opencode-serve revives it, but only at logon)
[2026-10-18 21:30:03] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 21:30:06] [INFO] airflow: all three realms green
[2026-10-18 22:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-18 22:30:06] [CRITICAL] airflow: airflow api check failed: timed out
[2026-10-18 23:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 23:00:15] [INFO] airflow: all three realms green
[2026-10-18 23:30:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-18 23:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-19 00:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 00:00:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 00:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 00:30:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 01:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 01:00:11] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 01:30:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 01:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 02:00:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 02:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 02:30:03] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 02:30:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 03:00:07] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 03:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 03:30:05] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 03:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'Remote end closed connection without response'}
[2026-10-19 04:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 04:00:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'HTTP Error 503: Service Unavailable', '/ops.json': 'HTTP Error 503: Service Unavailable', '/w': 'HTTP Error 503: Service Unavailable'}
[2026-10-19 04:30:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 04:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-19 05:00:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 05:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-19 05:30:06] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 05:30:09] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 06:00:09] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 06:00:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 06:30:04] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 06:30:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-19 07:00:31] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-19 07:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 19:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 19:00:45] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 19:30:28] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 19:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 20:00:42] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 20:00:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 20:30:33] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 20:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 21:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 21:00:52] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 21:32:08] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 21:32:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 22:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 22:01:14] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 22:31:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 22:31:58] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 23:03:03] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-21 23:03:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 23:31:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-21 23:31:17] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 00:01:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 00:01:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 00:35:16] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 00:35:18] [WARN] windows: portal :80 dead
[2026-10-22 00:35:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 00:36:12] [WARN] windows: portal :80 dead
[2026-10-22 00:36:14] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 00:36:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:00:35] [WARN] windows: portal :80 dead
[2026-10-22 01:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:00:38] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 01:31:15] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 01:31:18] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 01:31:25] [WARN] windows: portal :80 dead
[2026-10-22 02:00:38] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 02:00:40] [WARN] windows: portal :80 dead
[2026-10-22 02:00:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 02:37:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 02:37:57] [WARN] windows: portal :80 dead
[2026-10-22 02:38:00] [CRITICAL] airflow: airflow api check failed: timed out
[2026-10-22 03:00:25] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 03:00:27] [WARN] windows: portal :80 dead
[2026-10-22 03:32:25] [WARN] windows: portal :80 dead
[2026-10-22 03:32:44] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 03:32:54] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-22 04:02:12] [CRITICAL] airflow: airflow api check failed: timed out
[2026-10-22 04:02:14] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-22 04:03:11] [WARN] windows: portal :80 dead
[2026-10-22 04:31:05] [WARN] windows: portal :80 dead
[2026-10-22 04:31:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 04:32:20] [CRITICAL] airflow: airflow api check failed: timed out
[2026-10-22 05:03:59] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 05:04:03] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 05:30:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 05:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 06:00:23] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 06:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 06:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 06:30:34] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 07:00:33] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 07:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 07:00:43] [WARN] windows: portal :80 dead
[2026-10-22 07:30:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 07:30:26] [WARN] windows: portal :80 dead
[2026-10-22 07:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 08:00:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 08:00:38] [WARN] windows: portal :80 dead
[2026-10-22 08:30:24] [WARN] windows: portal :80 dead
[2026-10-22 08:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 08:30:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 09:00:25] [WARN] windows: portal :80 dead
[2026-10-22 09:00:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 09:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 09:30:24] [WARN] windows: portal :80 dead
[2026-10-22 09:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 09:30:33] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 10:00:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 10:00:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 10:00:33] [WARN] windows: portal :80 dead
[2026-10-22 10:30:25] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 10:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 10:30:32] [WARN] windows: portal :80 dead
[2026-10-22 11:00:20] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 11:00:24] [WARN] windows: portal :80 dead
[2026-10-22 11:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 11:30:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 11:30:28] [WARN] windows: portal :80 dead
[2026-10-22 11:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 12:00:25] [WARN] windows: portal :80 dead
[2026-10-22 12:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-22 12:00:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 12:30:36] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 12:30:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-22 12:30:41] [WARN] windows: portal :80 dead
[2026-10-22 13:00:29] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 13:00:30] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-22 13:00:40] [WARN] windows: portal :80 dead
[2026-10-22 13:30:27] [WARN] windows: portal :80 dead
[2026-10-22 13:30:29] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 13:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 14:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 14:00:37] [WARN] windows: portal :80 dead
[2026-10-22 14:00:39] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 14:30:24] [WARN] windows: portal :80 dead
[2026-10-22 14:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 14:30:28] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 15:00:38] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 15:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 15:00:39] [WARN] windows: portal :80 dead
[2026-10-22 15:30:25] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 15:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 15:30:33] [WARN] windows: portal :80 dead
[2026-10-22 16:08:04] [WARN] windows: portal :80 dead
[2026-10-22 16:08:08] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-22 16:08:11] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 16:30:26] [WARN] windows: portal :80 dead
[2026-10-22 16:30:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 16:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:00:35] [WARN] windows: portal :80 dead
[2026-10-22 17:00:36] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 17:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:30:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 17:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 17:30:34] [WARN] windows: portal :80 dead
[2026-10-22 18:00:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 18:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 18:00:40] [WARN] windows: portal :80 dead
[2026-10-22 18:30:40] [WARN] windows: portal :80 dead
[2026-10-22 18:30:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 18:30:46] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 19:00:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 19:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 19:00:35] [WARN] windows: portal :80 dead
[2026-10-22 19:30:37] [WARN] windows: portal :80 dead
[2026-10-22 19:30:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 19:30:39] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 20:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 20:00:45] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 20:00:46] [WARN] windows: portal :80 dead
[2026-10-22 20:30:29] [WARN] windows: portal :80 dead
[2026-10-22 20:30:31] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 20:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 21:00:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 21:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 21:00:34] [WARN] windows: portal :80 dead
[2026-10-22 21:30:23] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 21:30:24] [WARN] windows: portal :80 dead
[2026-10-22 21:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 22:00:27] [WARN] windows: portal :80 dead
[2026-10-22 22:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 22:00:28] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 23:05:20] [WARN] windows: portal :80 dead
[2026-10-22 23:05:23] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 23:05:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-22 23:30:38] [WARN] windows: portal :80 dead
[2026-10-22 23:30:40] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-22 23:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:00:24] [WARN] windows: portal :80 dead
[2026-10-23 00:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:00:32] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 00:30:22] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 00:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 00:30:28] [WARN] windows: portal :80 dead
[2026-10-23 01:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 01:00:27] [WARN] windows: portal :80 dead
[2026-10-23 01:00:33] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 01:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 01:30:23] [WARN] windows: portal :80 dead
[2026-10-23 01:30:25] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 02:00:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 02:00:25] [WARN] windows: portal :80 dead
[2026-10-23 02:00:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 02:30:18] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 02:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 02:30:23] [WARN] windows: portal :80 dead
[2026-10-23 03:00:21] [WARN] windows: portal :80 dead
[2026-10-23 03:00:23] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 03:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 03:30:28] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 03:30:29] [WARN] windows: portal :80 dead
[2026-10-23 04:00:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 04:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 04:00:32] [WARN] windows: portal :80 dead
[2026-10-23 04:30:18] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 04:30:20] [WARN] windows: portal :80 dead
[2026-10-23 04:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 05:00:23] [WARN] windows: portal :80 dead
[2026-10-23 05:00:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 05:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 05:30:20] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 05:30:21] [WARN] windows: portal :80 dead
[2026-10-23 05:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 06:00:23] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 06:00:24] [WARN] windows: portal :80 dead
[2026-10-23 06:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 06:30:25] [WARN] windows: portal :80 dead
[2026-10-23 06:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 06:30:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 07:00:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 07:00:28] [WARN] windows: portal :80 dead
[2026-10-23 07:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 07:30:24] [WARN] windows: portal :80 dead
[2026-10-23 07:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 07:30:31] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 08:00:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 08:00:30] [WARN] windows: portal :80 dead
[2026-10-23 08:00:37] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 08:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 08:30:25] [WARN] windows: portal :80 dead
[2026-10-23 08:30:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 09:00:27] [WARN] windows: portal :80 dead
[2026-10-23 09:00:28] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 09:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 09:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 09:30:28] [WARN] windows: portal :80 dead
[2026-10-23 09:30:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 10:01:32] [WARN] windows: portal :80 dead
[2026-10-23 10:01:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 10:01:42] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 10:30:32] [WARN] windows: portal :80 dead
[2026-10-23 10:30:32] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 10:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 11:00:15] [WARN] windows: portal :80 dead
[2026-10-23 11:00:16] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 11:00:18] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 11:30:26] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 11:30:27] [WARN] windows: portal :80 dead
[2026-10-23 11:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:00:34] [WARN] windows: portal :80 dead
[2026-10-23 12:00:35] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 12:00:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:30:34] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 12:30:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 12:30:39] [WARN] windows: portal :80 dead
[2026-10-23 13:00:30] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 13:00:33] [WARN] windows: portal :80 dead
[2026-10-23 13:00:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 13:30:25] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 13:30:26] [WARN] windows: portal :80 dead
[2026-10-23 13:30:29] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:00:34] [WARN] windows: portal :80 dead
[2026-10-23 14:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:00:35] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 14:30:24] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 14:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 14:30:25] [WARN] windows: portal :80 dead
[2026-10-23 15:00:30] [WARN] windows: portal :80 dead
[2026-10-23 15:00:32] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 15:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 15:30:43] [WARN] windows: portal :80 dead
[2026-10-23 15:30:44] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 15:30:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 16:00:58] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 'timed out'}
[2026-10-23 16:01:00] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 16:01:19] [WARN] windows: portal :80 dead
[2026-10-23 16:30:27] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 16:30:29] [WARN] windows: portal :80 dead
[2026-10-23 16:30:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:00:38] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 17:00:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:00:41] [WARN] windows: portal :80 dead
[2026-10-23 17:30:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-23 17:30:34] [WARN] airflow: 3 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-23 17:30:39] [WARN] windows: portal :80 dead
[2026-10-24 01:31:35] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 01:31:36] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 01:31:37] [WARN] windows: portal :80 dead
[2026-10-24 02:01:05] [WARN] windows: portal :80 dead
[2026-10-24 02:01:05] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 02:01:13] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 02:31:10] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-24 02:31:11] [WARN] windows: portal :80 dead
[2026-10-24 02:31:13] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 03:00:55] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-24 03:00:55] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 03:00:59] [WARN] windows: portal :80 dead
[2026-10-24 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 03:30:26] [WARN] windows: portal :80 dead
[2026-10-24 03:30:26] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 04:00:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 04:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 04:00:25] [WARN] windows: portal :80 dead
[2026-10-24 04:30:28] [WARN] windows: portal :80 dead
[2026-10-24 04:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 04:30:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 05:00:24] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 05:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 05:00:25] [WARN] windows: portal :80 dead
[2026-10-24 05:30:21] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 05:30:21] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 05:30:22] [WARN] windows: portal :80 dead
[2026-10-24 06:00:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 200, '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-24 06:00:26] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 06:00:26] [WARN] windows: portal :80 dead
[2026-10-24 06:30:32] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 06:30:32] [WARN] windows: portal :80 dead
[2026-10-24 06:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 07:00:29] [WARN] windows: portal :80 dead
[2026-10-24 07:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 07:00:36] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 07:30:25] [WARN] windows: portal :80 dead
[2026-10-24 07:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 07:30:30] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 08:00:29] [WARN] windows: portal :80 dead
[2026-10-24 08:00:31] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 08:00:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 08:30:24] [WARN] windows: portal :80 dead
[2026-10-24 08:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 08:30:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 09:01:10] [WARN] windows: portal :80 dead
[2026-10-24 09:01:11] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 09:01:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 09:30:27] [WARN] windows: portal :80 dead
[2026-10-24 09:30:27] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 09:30:33] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 10:01:27] [WARN] windows: portal :80 dead
[2026-10-24 10:01:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 10:01:32] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 10:30:37] [WARN] windows: portal :80 dead
[2026-10-24 10:30:37] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 10:30:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 11:50:18] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 11:50:19] [WARN] windows: portal :80 dead
[2026-10-24 11:50:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 11:50:35] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 11:50:36] [WARN] windows: portal :80 dead
[2026-10-24 11:50:39] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 20:34:42] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error [Errno 111] Connection refused>', '/w': '<urlopen error [Errno 111] Connection refused>'}
[2026-10-24 20:34:43] [WARN] windows: portal :80 dead
[2026-10-24 20:34:44] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 20:35:47] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 20:35:48] [WARN] windows: portal :80 dead
[2026-10-24 20:35:51] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:00:26] [WARN] windows: portal :80 dead
[2026-10-24 21:00:26] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 21:00:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:30:27] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 21:30:28] [WARN] windows: portal :80 dead
[2026-10-24 21:30:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 22:00:26] [WARN] windows: portal :80 dead
[2026-10-24 22:00:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 22:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 22:30:35] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 22:30:35] [WARN] windows: portal :80 dead
[2026-10-24 22:30:40] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 22:51:08] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-24 22:51:10] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 23:00:46] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 23:01:00] [WARN] windows: portal :80 dead
[2026-10-24 23:06:19] [WARN] gs_inventory_audit: 7 dotless paths never match any extension rule (makefile/dockerfile/Jenkinsfile): ; done, chocolate_server/6}, manifests/registry.ollama.ai/library/gemma4/26b, manifests/registry.ollama.ai/library/gemma4/31b-cloud
[2026-10-24 23:06:19] [WARN] gs_inventory_audit: binary extension rules would be counted as text: .jpg, .png, .zip
[2026-10-24 23:06:21] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-24 23:06:22] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:06:24] [WARN] win_task_guard: 24 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(3221225786), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1), StartCNBM(2147946720)
[2026-10-24 23:07:20] [WARN] win_task_guard: 24 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(3221225786), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1), StartCNBM(2147946720)
[2026-10-24 23:10:14] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-24 23:20:16] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:23:05] [WARN] win_task_guard: 24 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(3221225786), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1), StartCNBM(2147946720)
[2026-10-24 23:30:32] [WARN] windows: portal :80 dead
[2026-10-24 23:30:37] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-24 23:30:38] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-24 23:30:56] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-24 23:31:10] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:40:21] [WARN] mint_unit_guard: failed units on mint: e2e-check.service, thiscode-selfbackup.service, whatisthis-verify.service
[2026-10-24 23:45:08] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-24 23:53:45] [WARN] mint_unit_guard: status is stale (age=1311.768046s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:00:29] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 00:00:30] [WARN] windows: portal :80 dead
[2026-10-25 00:00:32] [WARN] mint_unit_guard: status is stale (age=1718.824233s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:00:34] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 00:00:45] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 00:10:09] [WARN] mint_unit_guard: status is stale (age=2295.399263s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 00:20:09] [WARN] mint_unit_guard: status is stale (age=2895.54501s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:30:19] [WARN] windows: portal :80 dead
[2026-10-25 00:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 00:30:22] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 00:30:23] [WARN] mint_unit_guard: status is stale (age=3510.102524s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:30:29] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 00:40:08] [WARN] mint_unit_guard: status is stale (age=4095.077372s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 00:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 00:50:09] [WARN] mint_unit_guard: status is stale (age=4695.534693s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:00:17] [WARN] windows: portal :80 dead
[2026-10-25 01:00:18] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 01:00:20] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 01:00:22] [WARN] mint_unit_guard: status is stale (age=5308.561968s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:00:31] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 01:10:09] [WARN] mint_unit_guard: status is stale (age=5895.340621s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:15:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 01:20:08] [WARN] mint_unit_guard: status is stale (age=6494.853827s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:30:20] [WARN] windows: portal :80 dead
[2026-10-25 01:30:20] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 01:30:22] [WARN] mint_unit_guard: status is stale (age=7108.652606s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 01:30:28] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 01:40:10] [WARN] mint_unit_guard: status is stale (age=7697.148468s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 01:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 01:50:11] [WARN] mint_unit_guard: status is stale (age=8297.292559s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:00:16] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 02:00:19] [WARN] windows: portal :80 dead
[2026-10-25 02:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 02:00:22] [WARN] mint_unit_guard: status is stale (age=8908.208477s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:00:34] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 02:10:11] [WARN] mint_unit_guard: status is stale (age=9497.321706s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 02:20:10] [WARN] mint_unit_guard: status is stale (age=10096.261402s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:30:25] [WARN] windows: portal :80 dead
[2026-10-25 02:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 02:30:26] [WARN] mint_unit_guard: status is stale (age=10712.891341s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:30:29] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 02:30:33] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 02:40:15] [WARN] mint_unit_guard: status is stale (age=11301.574916s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 02:45:03] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 02:50:10] [WARN] mint_unit_guard: status is stale (age=11896.315851s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:00:24] [WARN] windows: portal :80 dead
[2026-10-25 03:00:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 03:00:26] [WARN] mint_unit_guard: status is stale (age=12512.737243s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 03:00:39] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 03:10:10] [WARN] mint_unit_guard: status is stale (age=13096.355468s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 03:20:09] [WARN] mint_unit_guard: status is stale (age=13696.049932s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:30:25] [WARN] windows: portal :80 dead
[2026-10-25 03:30:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 03:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 03:30:27] [WARN] mint_unit_guard: status is stale (age=14313.955861s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:30:35] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 03:44:29] [WARN] mint_unit_guard: status is stale (age=15155.397437s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 03:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 03:50:12] [WARN] mint_unit_guard: status is stale (age=15498.214238s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:00:17] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 04:00:18] [WARN] windows: portal :80 dead
[2026-10-25 04:00:18] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 04:00:19] [WARN] mint_unit_guard: status is stale (age=16105.4847s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:00:26] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 04:10:12] [WARN] mint_unit_guard: status is stale (age=16698.290745s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 04:21:58] [WARN] mint_unit_guard: status is stale (age=17404.261415s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:30:21] [WARN] windows: portal :80 dead
[2026-10-25 04:30:22] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 04:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': '<urlopen error timed out>'}
[2026-10-25 04:30:23] [WARN] mint_unit_guard: status is stale (age=17909.947818s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:30:29] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 04:40:12] [WARN] mint_unit_guard: status is stale (age=18498.300322s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 04:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 04:50:10] [WARN] mint_unit_guard: status is stale (age=19097.034653s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:00:19] [WARN] windows: portal :80 dead
[2026-10-25 05:00:22] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 05:00:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 05:00:24] [WARN] mint_unit_guard: status is stale (age=19710.23885s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:00:35] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 05:10:08] [WARN] mint_unit_guard: status is stale (age=20295.034449s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 05:20:08] [WARN] mint_unit_guard: status is stale (age=20894.618043s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:23:06] [WARN] win_task_guard: 25 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(1), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1), StartCNBM(2147946720)
[2026-10-25 05:30:20] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 05:30:22] [WARN] mint_unit_guard: status is stale (age=21508.275618s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:30:22] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 05:30:26] [WARN] windows: portal :80 dead
[2026-10-25 05:30:29] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 05:40:09] [WARN] mint_unit_guard: status is stale (age=22095.862163s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 05:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 05:50:08] [WARN] mint_unit_guard: status is stale (age=22695.129874s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:00:21] [WARN] windows: portal :80 dead
[2026-10-25 06:00:21] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 06:00:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 06:00:25] [WARN] mint_unit_guard: status is stale (age=23311.434065s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:00:34] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 06:10:09] [WARN] mint_unit_guard: status is stale (age=23895.926829s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 06:20:11] [WARN] mint_unit_guard: status is stale (age=24497.685112s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 06:30:25] [WARN] windows: portal :80 dead
[2026-10-25 06:30:29] [WARN] mint_unit_guard: status is stale (age=25115.757686s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:30:37] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 06:30:43] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 06:40:09] [WARN] mint_unit_guard: status is stale (age=25695.89726s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 06:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 06:54:48] [WARN] mint_unit_guard: status is stale (age=26574.172435s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:00:20] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 07:00:21] [WARN] windows: portal :80 dead
[2026-10-25 07:00:24] [WARN] mint_unit_guard: status is stale (age=26910.825477s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:00:38] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 07:00:48] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 07:10:07] [WARN] mint_unit_guard: status is stale (age=27493.265635s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 07:20:10] [WARN] mint_unit_guard: status is stale (age=28096.199642s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:30:22] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 07:30:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 07:30:27] [WARN] windows: portal :80 dead
[2026-10-25 07:30:30] [WARN] mint_unit_guard: status is stale (age=28717.080066s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:30:41] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 07:40:11] [WARN] mint_unit_guard: status is stale (age=29298.058714s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 07:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 07:50:09] [WARN] mint_unit_guard: status is stale (age=29896.091624s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:00:28] [WARN] windows: portal :80 dead
[2026-10-25 08:00:29] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 08:00:33] [WARN] mint_unit_guard: status is stale (age=30519.573608s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:00:47] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 08:00:49] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 08:10:08] [WARN] mint_unit_guard: status is stale (age=31094.848577s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:15:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 08:20:08] [WARN] mint_unit_guard: status is stale (age=31694.951801s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:30:23] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 08:30:24] [WARN] windows: portal :80 dead
[2026-10-25 08:30:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 08:30:31] [WARN] mint_unit_guard: status is stale (age=32317.944091s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:30:37] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 08:40:09] [WARN] mint_unit_guard: status is stale (age=32895.700355s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 08:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 08:50:09] [WARN] mint_unit_guard: status is stale (age=33495.810445s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:00:24] [WARN] windows: portal :80 dead
[2026-10-25 09:00:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 09:00:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 09:00:30] [WARN] mint_unit_guard: status is stale (age=34116.448203s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:00:39] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 09:10:08] [WARN] mint_unit_guard: status is stale (age=34694.751492s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:15:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 09:20:08] [WARN] mint_unit_guard: status is stale (age=35294.40553s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 09:30:26] [WARN] windows: portal :80 dead
[2026-10-25 09:30:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 09:30:31] [WARN] mint_unit_guard: status is stale (age=35917.845666s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:30:45] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 09:40:09] [WARN] mint_unit_guard: status is stale (age=36495.25042s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 09:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 09:50:09] [WARN] mint_unit_guard: status is stale (age=37095.56727s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:00:26] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 10:00:27] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 10:00:29] [WARN] windows: portal :80 dead
[2026-10-25 10:00:30] [WARN] mint_unit_guard: status is stale (age=37716.750948s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:00:49] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 10:10:11] [WARN] mint_unit_guard: status is stale (age=38297.635967s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:15:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 10:20:08] [WARN] mint_unit_guard: status is stale (age=38894.942945s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:30:22] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 10:30:25] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 10:30:28] [WARN] mint_unit_guard: status is stale (age=39514.33011s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:30:32] [WARN] windows: portal :80 dead
[2026-10-25 10:30:36] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 10:40:09] [WARN] mint_unit_guard: status is stale (age=40095.771506s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 10:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 10:50:11] [WARN] mint_unit_guard: status is stale (age=40697.985803s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 11:00:16] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 11:00:19] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 11:00:21] [WARN] windows: portal :80 dead
[2026-10-25 11:00:27] [WARN] mint_unit_guard: status is stale (age=41313.164163s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 11:01:06] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:10:38] [WARN] mint_unit_guard: status is stale (age=52724.257995s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 14:10:40] [WARN] windows: portal :80 dead
[2026-10-25 14:10:41] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 14:10:48] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:11:10] [WARN] windows: portal :80 dead
[2026-10-25 14:11:15] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:11:16] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 14:11:21] [WARN] mint_unit_guard: status is stale (age=52767.885552s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 14:11:40] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:11:46] [WARN] win_task_guard: 26 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), OneDrive Reporting Task-S-1-5-21-420929422-2569896004-3728267905-1001(267009), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(1), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1)
[2026-10-25 14:12:14] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:20:10] [WARN] mint_unit_guard: status is stale (age=53296.898437s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 14:30:32] [CRITICAL] mint: mint front probe failed: {'/airflow.json': '<urlopen error timed out>', '/ops.json': '<urlopen error timed out>', '/w': '<urlopen error timed out>'}
[2026-10-25 14:30:33] [WARN] windows: portal :80 dead
[2026-10-25 14:30:35] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 14:30:38] [WARN] mint_unit_guard: status is stale (age=53924.307006s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 14:30:47] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:40:13] [WARN] mint_unit_guard: status is stale (age=54499.878286s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 14:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 14:50:09] [WARN] mint_unit_guard: status is stale (age=55095.603169s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:00:27] [WARN] windows: portal :80 dead
[2026-10-25 15:00:28] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 15:00:32] [WARN] mint_unit_guard: status is stale (age=55718.358755s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 15:00:49] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 15:10:09] [WARN] mint_unit_guard: status is stale (age=56295.258546s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 15:20:10] [WARN] mint_unit_guard: status is stale (age=56896.803405s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:30:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 15:30:28] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 15:30:31] [WARN] mint_unit_guard: status is stale (age=57517.775883s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:30:38] [WARN] windows: portal :80 dead
[2026-10-25 15:30:43] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 15:40:09] [WARN] mint_unit_guard: status is stale (age=58095.700581s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 15:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 15:50:12] [WARN] mint_unit_guard: status is stale (age=58698.288042s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:00:29] [WARN] windows: portal :80 dead
[2026-10-25 16:00:30] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 16:00:34] [WARN] mint_unit_guard: status is stale (age=59320.311218s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:00:45] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 16:00:52] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 16:10:09] [WARN] mint_unit_guard: status is stale (age=59895.971921s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 16:17:00] [WARN] gs_inventory_audit: 7 dotless paths never match any extension rule (makefile/dockerfile/Jenkinsfile): ; done, chocolate_server/6}, manifests/registry.ollama.ai/library/gemma4/26b, manifests/registry.ollama.ai/library/gemma4/31b-cloud
[2026-10-25 16:17:00] [WARN] gs_inventory_audit: binary extension rules would be counted as text: .jpg, .png, .zip
[2026-10-25 16:20:09] [WARN] mint_unit_guard: status is stale (age=60495.760215s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 16:30:25] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 16:30:29] [WARN] mint_unit_guard: status is stale (age=61115.723612s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:30:35] [WARN] windows: portal :80 dead
[2026-10-25 16:30:40] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 16:40:07] [WARN] mint_unit_guard: status is stale (age=61694.088556s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 16:45:04] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 16:50:09] [WARN] mint_unit_guard: status is stale (age=62295.368309s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:00:31] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 17:00:33] [WARN] windows: portal :80 dead
[2026-10-25 17:00:34] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 17:00:37] [WARN] mint_unit_guard: status is stale (age=62923.18249s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:00:49] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 17:10:09] [WARN] mint_unit_guard: status is stale (age=63495.431402s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 17:20:11] [WARN] mint_unit_guard: status is stale (age=64098.02487s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:23:05] [WARN] win_task_guard: 25 scheduled task(s) failing: amd-llm(1), OllamaStart(2147942402), OneDrive Standalone Update Task-S-1-5-21-420929422-2569896004-3728267905-1001(2147806724), SaraInfinity-Ngrok(3221225786), SaraInfinity-StartAll(1), SaraInfinity-Watchdog(267014), SARA_TUNNEL_LOGON(1), StartCN(1)
[2026-10-25 17:30:24] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 17:30:24] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 17:30:31] [WARN] mint_unit_guard: status is stale (age=64717.799789s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:30:35] [WARN] windows: portal :80 dead
[2026-10-25 17:30:41] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 17:40:11] [WARN] mint_unit_guard: status is stale (age=65297.659516s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 17:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 17:50:09] [WARN] mint_unit_guard: status is stale (age=65895.628493s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 18:00:29] [WARN] windows: portal :80 dead
[2026-10-25 18:00:31] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 18:00:34] [WARN] mint_unit_guard: status is stale (age=66521.015136s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 18:00:44] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 18:00:50] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 18:10:09] [WARN] mint_unit_guard: status is stale (age=67095.757515s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 18:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 18:20:10] [WARN] mint_unit_guard: status is stale (age=67696.682409s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:12:45] [WARN] mint_unit_guard: status is stale (age=70851.766526s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:12:49] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 19:12:52] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 19:12:53] [WARN] windows: portal :80 dead
[2026-10-25 19:13:18] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 19:13:22] [WARN] mint_unit_guard: status is stale (age=70888.513801s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:13:35] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 19:15:14] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 19:20:10] [WARN] mint_unit_guard: status is stale (age=71297.037866s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:30:30] [WARN] windows: portal :80 dead
[2026-10-25 19:30:31] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 19:30:35] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': '<urlopen error timed out>'}
[2026-10-25 19:30:45] [WARN] mint_unit_guard: status is stale (age=71931.548936s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:31:13] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 19:40:13] [WARN] mint_unit_guard: status is stale (age=72499.87376s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 19:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 19:50:12] [WARN] mint_unit_guard: status is stale (age=73098.587528s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:00:41] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 20:00:43] [WARN] windows: portal :80 dead
[2026-10-25 20:00:53] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 20:00:53] [WARN] mint_unit_guard: status is stale (age=73739.696925s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:18:43] [WARN] mint_unit_guard: status is stale (age=74809.168126s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:19:02] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 20:20:14] [WARN] mint_unit_guard: status is stale (age=74901.132865s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:31:07] [WARN] windows: portal :80 dead
[2026-10-25 20:31:12] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 'timed out', '/w': 200}
[2026-10-25 20:31:15] [WARN] mint_unit_guard: status is stale (age=75561.933081s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:31:26] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 20:31:30] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 20:40:37] [WARN] mint_unit_guard: status is stale (age=76124.033837s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 20:48:08] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 20:50:19] [WARN] mint_unit_guard: status is stale (age=76706.096877s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:01:02] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-25 21:01:03] [WARN] windows: portal :80 dead
[2026-10-25 21:01:06] [WARN] mint_unit_guard: status is stale (age=77352.269876s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:01:20] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 21:01:31] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 21:10:09] [WARN] mint_unit_guard: status is stale (age=77895.562274s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:15:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 21:20:11] [WARN] mint_unit_guard: status is stale (age=78498.082551s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:30:30] [WARN] windows: portal :80 dead
[2026-10-25 21:30:31] [WARN] airflow: 4 dag row(s) have no file in dags/: zz_write_channel_probe, infinity_action_runner, infinity_action_catalog, dl3ds_watch -- their files were deleted or renamed (last parsed 2026-10-04/08). The rows cannot be deleted without taking their run history with them (task_instance -> dag_version), so this is a decision: restore the file, or accept losing that history. The guard will not delete it for you.
[2026-10-25 21:30:35] [WARN] mint_unit_guard: status is stale (age=79121.59657s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:30:46] [CRITICAL] mint: mint front probe failed: {'/airflow.json': 'timed out', '/ops.json': 200, '/w': 200}
[2026-10-25 21:30:49] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 21:40:13] [WARN] mint_unit_guard: status is stale (age=79699.89759s > 900s): mint_status_push timer is dead or the SMB push fails
[2026-10-25 21:45:05] [WARN] botjoy_relay_probe: relay 127.0.0.1:4197 is refused -- infinity_botjoy_studio/do_brief will fail its next run
[2026-10-25 21:50:12] [WARN] mint_unit_guard: status is stale (age=80298.989759s > 900s): mint_status_push timer is dead or the SMB push fails