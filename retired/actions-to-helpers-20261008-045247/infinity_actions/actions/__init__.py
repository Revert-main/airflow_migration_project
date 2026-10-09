"""Built-in actions.

Every module here is imported once by registry.discover(). Keep them free of
Airflow imports so they stay callable from a plain shell, which is what makes a
failure reproducible outside a DAG run.
"""

from __future__ import annotations