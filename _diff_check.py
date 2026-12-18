# -*- coding: utf-8 -*-
import io
PATH = r"F:\Users\User\airflow_migration_project\pages\index.html"
LOG = r"F:\Users\User\airflow_migration_project\_diff_check.log"
src = io.open(PATH, encoding="utf-8").read()
lines = [l for l in src.split("\n") if '"/vscode"' in l or '"/guide"' in l]
o = io.open(LOG, "w", encoding="utf-8")
for l in lines:
    o.write("LINE: %r\n" % l.strip())
    o.write("CODEPOINTS: %s\n" % " ".join("U+%04X" % ord(c) for c in l.strip()))
    o.write("---\n")
o.close()
print("ok")
