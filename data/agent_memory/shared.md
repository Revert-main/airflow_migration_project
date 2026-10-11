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
- **opencode**: รันบน Windows (PID 16032, 33512) model=space-bunny-free
- **WinRM**: เปิดบน 192.168.1.41:5985 (สำหรับสั่งงานจาก Mint)
- **SSH**: เปิดบน Mint (user tglocal, sudo)
- **SMB**: \\192.168.108.1\users\User\airflow_migration_project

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
- เปิด WinRM บน 192.168.1.41 (สำหรับสั่งงานจาก Mint)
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
- WSL IP: 192.168.1.41 (mirrored networking, เปลี่ยนจาก 192.168.1.21)
- Windows host: 192.168.108.1 (VMnet8), 192.168.144.1 (VMnet1), 192.168.1.41 (Wi-Fi 2)
- Mint IP: 192.168.108.128
- ไฟล์ gguf ทั้งหมด 17.45GB อยู่ครบ (ไม่ลบตามสั่ง)

## ลิงก์สำคัญ
- Blueprint: `D:\thisgood\BLUEPRINT.md`
- Agents guide: `C:\Users\User\OneDrive\agents-guide.md`
- Mode chat: http://127.0.0.1:8022/api/chat
- Portal: http://192.168.108.1:80
- Airflow API: http://192.168.108.1:8082/airflow-api
- ngrok: tunnel สาธารณะ
- whatisthis app: C:\Program Files\whatisthis\app\
- opencode config: C:\Users\User\.config\opencode\opencode.json
- shared memory: D:\agent_memory\
