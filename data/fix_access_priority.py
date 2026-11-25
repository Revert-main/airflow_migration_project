from pathlib import Path
p=Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s=p.read_text(encoding='utf-8',errors='replace')
old = "        var isAccess=/this-pc|localhost|127\\.0\\.0\\.1|::1|พอร์ต 80|port 80\\b|ทุกเครือข่าย|ไวไฟ|wifi|\\blan\\b/.test(m) && /เข้า|access|ใช้ได้|เปิด|reach|ได้ไหม|ยังไง|ต่อ/.test(m);"
new = "        var portHits=(m.match(/\\b(80|8081|8088|8091|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794)\\b/g)||[]).length;\n        var isAccess=/this-pc|localhost|127\\.0\\.0\\.1|::1|พอร์ต 80|port 80\\b|ทุกเครือข่าย|ไวไฟ|wifi|\\blan\\b/.test(m) && /เข้า|access|ใช้ได้|เปิด|reach|ได้ไหม|ยังไง|ต่อ/.test(m) && !(portHits>=2) && !(/ต่างกัน|เปรียบเทียบ|แต่ละ|ทำอะไร|หน้าที่|คืออะไร/.test(m) && portHits>=1 && /พอร์ต|port/.test(m));"
if old not in s:
    print('MISS')
else:
    s=s.replace(old,new); p.write_text(s,encoding='utf-8'); print('ok')

# time: real 2026-11-25T08:34:05.334Z  |  warped 2026-11-25T08:34:48.787Z (+00:00:02.171)  |  5.0x  |  saved 2.171s  |  real 00:00:01.086  |  modelled 00:00:03.258  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
