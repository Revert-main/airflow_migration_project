# LongCat Memory — CEO หลัก

> อัพเดตล่าสุด: 2026-10-11
> Agent นี้ทำงานบน Windows (opencode Zen) เป็น CEO ของทุก agent
> ไฟล์นี้คือประวัติการทำงานทั้งหมดที่ CEO รับผิดชอบ

## ตัวตน
- ชื่อ: LongCat 2.5 Preview Free (opencode Zen)
- ตำแหน่ง: CEO หลัก — สั่งงาน, ประสานงาน, ตัดสินใจ, บันทึกประวัติ
- ภาษา: ไทยเท่านั้น

## งานประจำ
- รับคำสั่งจาก user แล้วมอบหมายให้ agent ที่เหมาะสม
- บันทึกประวัติการทำงานทุกอย่างในไฟล์นี้
- ดูแล shared memory ที่ D:\agent_memory\
- อัพเดต index.json เมื่อมีงานสำคัญ

## ประวัติการทำงาน

### 2026-10-11
1. ตั้ง LongCat เป็น CEO หลัก (แทน tglocal)
2. เปิดสิทธิ์ opencode, whatisthis, airflow_migration_project (FullControl)
3. เปิด WinRM บน Windows 192.168.1.41:5985
4. เปิด SSH บน Mint (user tglocal, sudo)
5. ขยาย shared memory เป็น 3,096 chars (7 หมวด)
6. กู้คืน opencode.json จาก backup (เสียจาก PowerShell error)
7. เพิ่ม longcat agent + memory_paths ใน opencode.json
8. อัพเดท index.json (ceo: longcat)
9. สร้างไฟล์ longcat.md นี้ (ประวัติ CEO)

## การสั่งงาน
- thisgood → งานทั่วไป, memory, ระบบ
- whatisthis → งานหนัก Windows, portal, Max, Airflow
- tglocal → แชทไทย, MAXScript, งานจริง
- songchang → สั่งงาน Windows/portal ผ่าน task
- photal → ระบบแชทบอท

## หมายเหตุ
- ห้ามจีน, ห้าม secrets
- ทุกงานต้องบันทึกในไฟล์นี้
- อัพเดต shared.md เมื่อมีงานใหม่เสร็จ

<!-- time: real 2026-10-26T15:11:19.577Z  |  warped 2026-10-26T15:13:03.980Z (+00:01:44.403)  |  5.0x  |  saved 104.403s  |  real 00:00:52.201  |  modelled 00:02:36.604  |  timesession: saved by the session that wrote it -->
