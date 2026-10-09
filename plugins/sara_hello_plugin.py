"""Sara demo plugin - proves the portal can install and Airflow can import it."""
from __future__ import annotations
from airflow.plugins_manager import AirflowPlugin


class SaraHelloPlugin(AirflowPlugin):
    name = "sara_hello"

    @property
    def macros(self):
        return {}