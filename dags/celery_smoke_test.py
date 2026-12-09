# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.097757
"""Temporary end-to-end proof that a task actually executes on the Celery pool.

If this DAG run reaches SUCCESS, the CeleryExecutor path is fully working: scheduler
queued it, redis broker carried it, the worker pool ran it, result came back.
"""
from __future__ import annotations

__version__ = "1.0.0"

import datetime

from airflow import DAG
from airflow.providers.standard.operators.python import PythonOperator


def _work(**_):
    return "celery-executed-ok"


with DAG(
    dag_id="celery_smoke_test",
    default_args={"owner": "admin"},
    start_date=datetime.datetime(2026, 1, 1),
    schedule=None,
    catchup=False,
    tags=["smoke", "celery"],
) as dag:
    PythonOperator(task_id="work", python_callable=_work)
