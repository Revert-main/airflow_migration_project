import sqlite3, tempfile, os
p = os.path.join(tempfile.gettempdir(), 'alter_test.db')
if os.path.exists(p):
    os.remove(p)
c = sqlite3.connect(p)
c.execute("CREATE TABLE t(id INTEGER PRIMARY KEY, name TEXT)")
c.execute("INSERT INTO t(name) VALUES ('old')")
c.commit()
c.execute("ALTER TABLE t ADD COLUMN user_id TEXT DEFAULT 'whatisthis@sara.com'")
c.commit()
print('existing row ->', c.execute('SELECT name, user_id FROM t').fetchone())
c.execute("INSERT INTO t(name, user_id) VALUES ('new', 'x@y')")
c.commit()
print('all ->', c.execute('SELECT name, user_id FROM t').fetchall())
c.close()
os.remove(p)

# time: real 2026-12-26T13:03:20.412Z  |  warped 2026-12-26T13:03:21.520Z (+00:00:00.929)  |  5.0x  |  saved 0.929s  |  real 00:00:00.464  |  modelled 00:00:01.393  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
