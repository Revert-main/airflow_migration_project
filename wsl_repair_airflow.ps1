# Bounce the Airflow stack inside WSL.
#
# The Airflow units in WSL are system units: a normal shell cannot stop or
# start them (no passwordless sudo), but every one of them carries
# Restart=always, so killing the MainPID makes systemd bring it straight
# back. That is the documented way to restart them from this side, and it
# is what the watchdog's airflow check uses when the API stops answering.
#
# Only the MainPID is killed, never a pattern: this must not touch the
# portal, the gateway, or anything else that happens to be a node process.
wsl.exe -d Ubuntu-26.04 -u root -- bash -lc 'for u in airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker; do pid=$(systemctl show -p MainPID --value $u 2>/dev/null); if [ -n "$pid" ] && [ "$pid" != "0" ]; then echo "bouncing $u pid $pid"; kill -9 $pid 2>/dev/null; fi; done; sleep 3; systemctl is-active airflow-api-server airflow-scheduler airflow-triggerer airflow-celery-worker'
