"""Demo Airflow plugin served over HTTP to test the portal's install-from-URL path."""
from __future__ import annotations

from airflow.plugins_manager import AirflowPlugin


class SaraUrlDemoPlugin(AirflowPlugin):
    name = "sara_url_demo"

    @property
    def macros(self):
        return {}
