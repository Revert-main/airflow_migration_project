import sqlite3
for p in [r'E:\whoisthis_db\music_skills.db', r'E:\whoisthis_db\music_history.db']:
    try:
        c = sqlite3.connect('file:' + p.replace('\\', '/') + '?mode=ro', uri=True)
        tabs = [r[0] for r in c.execute("SELECT name FROM sqlite_master WHERE type='table'")]
        print('==', p, tabs)
        for t in tabs:
            cols = [r[1] for r in c.execute('PRAGMA table_info(%s)' % t)]
            n = c.execute('SELECT COUNT(*) FROM %s' % t).fetchone()[0]
            print('  ', t, n, cols)
        c.close()
    except Exception as e:
        print('ERR', p, e)

# time: real 2026-11-25T08:34:06.868Z  |  warped 2026-11-25T08:34:53.389Z (+00:00:05.239)  |  5.0x  |  saved 5.239s  |  real 00:00:02.620  |  modelled 00:00:07.859  |  Bot-Photal release: setup wizard, welcome page, bootable ISO, model preference, warp 5x
