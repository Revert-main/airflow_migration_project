from pathlib import Path
p=Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s=p.read_text(encoding='utf-8',errors='replace')
old = "        var isPorts=/พอร์ต|port\\b|8088|8081|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794|\\b80\\b/.test(m) && /คือ|ทำอะไร|ใช้อะไร|อะไร|ไหน|ทำงาน|listen|เปิด|หน้าที่/.test(m);"
new = "        var isPorts=/พอร์ต|port\\b|8088|8081|8092|4096|5433|6379|8788|8022|5000|4196|8793|8794|\\b80\\b/.test(m) && /คือ|ทำอะไร|ใช้อะไร|อะไร|ไหน|ทำงาน|listen|เปิด|หน้าที่|ต่าง|ต่างกัน|เปรียบเทียบ|แต่ละ|แยก|เทียบ|ยังไง/.test(m);"
if old not in s:
    print('MISS')
    i=s.find('var isPorts=/')
    print(s[i:i+80])
else:
    s=s.replace(old,new); p.write_text(s,encoding='utf-8'); print('ok')

# time: real 2026-11-25T08:34:05.418Z  |  warped 2026-11-25T08:34:49.039Z (+00:00:02.339)  |  5.0x  |  saved 2.339s  |  real 00:00:01.170  |  modelled 00:00:03.509  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
