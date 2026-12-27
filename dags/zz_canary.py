import datetime, os, traceback
try:
    ts = datetime.datetime.now().isoformat(timespec="seconds")
    for p in ("/mnt/c/Users/User/airflow_migration_project/dags/zz_canary_out.txt",
              r"C:\Users\User\airflow_migration_project\dags\zz_canary_out.txt"):
        try:
            open(p, "a").write("imported %s by pid %d\n" % (ts, os.getpid()))
        except Exception:
            pass
except Exception:
    pass
