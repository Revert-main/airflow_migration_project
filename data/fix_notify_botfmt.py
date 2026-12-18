from pathlib import Path
p=Path(r"F:\Users\User\airflow_migration_project\chocolate_server\server.cjs")
s=p.read_text(encoding='utf-8',errors='replace')
old = "                var st=ns.json.state||{}, cfg=st.lastConfig||{};\n                lines.push((lines.length?'\\n':'')+'ระบบแจ้งเตือน (ทำงานจริง, fanout ทุก localhost)');\n                lines.push('- /api/notify/status = ok, localhost_bases='+JSON.stringify(ns.json.localhost_bases||[]));\n                lines.push('- config: airflow_fail='+cfg.notify_airflow_fail+' services='+cfg.notify_services+' memory='+cfg.notify_memory+' interval_min='+cfg.notify_interval_min);"
new = "                var st=ns.json.state||{}, cfg=st.lastConfig||st.config||ns.json.config||{};\n                // tolerate different key shapes\n                var af=(cfg.notify_airflow_fail!=null?cfg.notify_airflow_fail:(cfg.airflow_fail!=null?cfg.airflow_fail:st.notify_airflow_fail));\n                var sv=(cfg.notify_services!=null?cfg.notify_services:(cfg.services!=null?cfg.services:st.notify_services));\n                var mm=(cfg.notify_memory!=null?cfg.notify_memory:(cfg.memory!=null?cfg.memory:st.notify_memory));\n                var iv=(cfg.notify_interval_min!=null?cfg.notify_interval_min:(cfg.interval_min!=null?cfg.interval_min:st.notify_interval_min));\n                lines.push((lines.length?'\\n':'')+'ระบบแจ้งเตือน (ทำงานจริง, fanout ทุก localhost)');\n                lines.push('- /api/notify/status = ok, localhost_bases='+JSON.stringify(ns.json.localhost_bases||[]));\n                lines.push('- config: airflow_fail='+af+' services='+sv+' memory='+mm+' interval_min='+iv);"
if old not in s:
    print('MISS')
    # find nearby
    i=s.find('notify dispatcher live')
    print(i)
else:
    s=s.replace(old,new); p.write_text(s,encoding='utf-8'); print('ok')

# time: real 2026-12-16T04:04:05.905Z  |  warped 2026-12-16T04:04:30.052Z (+00:00:15.931)  |  5.0x  |  saved 15.931s  |  real 00:00:07.965  |  modelled 00:00:23.896  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
