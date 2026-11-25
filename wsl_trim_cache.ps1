# Release the WSL guest's page cache back to the Windows host.
#
# The WSL VM's memory is the host's memory: vmmemWSL sat at 2529 MB while
# the Airflow stack inside it needs about 2.0 GB of working set, so roughly
# half of it was cache the host could have had. Under that pressure the
# vsock relay stops accepting sessions (the Airflow DAGs then fail with
# "UtilAcceptVsock: accept4 failed 110") and the host's memory floor
# (1.5 GB free, declared in dags/ps_plan.json) is missed.
#
# Dropping the cache inside WSL costs nothing: the pages come back from
# disk when something asks for them, and nothing is deleted.
wsl.exe -d Ubuntu-26.04 -u root -- bash -lc 'sync; echo 3 > /proc/sys/vm/drop_caches; free -m | head -2'
