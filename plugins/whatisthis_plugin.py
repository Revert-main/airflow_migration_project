"""whatisthis system plugin: cross-machine URL macros and dashboard links.

The setup has three fixed places worth linking to from any task: the Ubuntu
localsync service (8092), the whatisthis dashboard (8080) and the SARA portal
on Windows (80). DAGs on the Windows side call the Ubuntu side on every run,
so these URLs are system constants, not per-DAG values.

Loaded fresh by every task run: Airflow 3.3 integrate_macros_plugins builds
``(o.__name__, o) for o in plugin.macros``, so macros MUST be a list of
functions -- a dict yields string keys and every task dies with
AttributeError: str has no __name__. Verified against
apache-airflow-core-3.3.2 plugins_manager.make_module.

AF3.3.2 exposes the genuine link base class as airflow.sdk.BaseOperatorLink;
the old airflow.models.baseoperator.BaseLink import no longer exists here.
"""
from __future__ import annotations

from airflow.plugins_manager import AirflowPlugin
from airflow.sdk import BaseOperatorLink as BaseLink

UBUNTU_SYNC = "http://192.168.196.128:8092"
# Stale subnet + dead port: 192.168.108.x was the old LAN and 8080 no longer
# listens. The Ubuntu web front door now lives on the current LAN address
# (measured via /tools/health local_ip 2026-12-25) and the portal is on :80.
UBUNTU_WEB = "http://192.168.1.28:80"
# Standard (measured 2026-12-12): from WSL the Windows portal answers on the
# shared loopback 127.0.0.1:80, so portal() uses loopback -- stable under
# DHCP. The old literal 192.168.1.37 is dead (the Wi-Fi host address has been
# .10, then .45, now static .23; a LAN literal also fails the guest hairpin).
# Mint has no loopback sharing with this host, so UBUNTU_* keep LAN literals.
PORTAL = "http://127.0.0.1"


def ubuntu_sync(path="/status"):
    """URL of the Ubuntu localsync service: /health /status /sync /dagdiff."""
    return UBUNTU_SYNC + path


def ubuntu_web(path="/"):
    """URL of the whatisthis dashboard on the Ubuntu side."""
    return UBUNTU_WEB + path


def portal(path="/"):
    """URL of the SARA portal on the Windows host."""
    return PORTAL + path


class UbuntuSyncLink(BaseLink):
    """Task extra link straight to the sync status on the other machine."""

    name = "ubuntu_sync"

    def get_link(self, operator, *args, **kwargs):
        return UBUNTU_SYNC + "/status"


class WhatisthisPlugin(AirflowPlugin):
    name = "whatisthis"
    # A list, not a dict: make_module iterates it expecting objects with
    # __name__. A dict breaks every task run in the installation.
    macros = [ubuntu_sync, ubuntu_web, portal]
    global_operator_extra_links = [UbuntuSyncLink()]
