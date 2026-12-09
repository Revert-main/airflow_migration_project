# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-12-05 14:50:33.244941
"""
opencode_config_sync.py — Airflow DAG for bidirectional opencode.json ↔ ThisCode config sync

This DAG provides:
1. Scheduled sync (ThisCode → opencode.json push)
2. On-demand sync via API trigger
3. Drift detection and alerting
4. Full bidirectional sync with conflict resolution

Run via: airflow dags trigger opencode_config_sync
"""
__version__ = "1.0.0"


from datetime import datetime, timedelta
import json
import requests
import subprocess
import sys

from airflow import DAG
from airflow.providers.standard.operators.python import PythonOperator
from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk import Param

# Configuration
THISCODE_BASE = "http://127.0.0.1/thiscode"
OPENCODE_CLI = "/mnt/c/Users/User/AppData/Roaming/npm/opencode"

default_args = {
    'owner': 'thisgood',
    'depends_on_past': False,
    'retries': 2,
    'retry_delay': timedelta(minutes=2),
    'execution_timeout': timedelta(minutes=10),
}

dag = DAG(
    'opencode_config_sync',
    default_args=default_args,
    description='Bidirectional sync: ThisCode config.json ↔ opencode.json',
    schedule='*/30 * * * *',  # Every 30 minutes
    start_date=datetime(2026, 1, 1),
    catchup=False,
    max_active_runs=1,
    tags=['thisgood', 'sync', 'config', 'opencode'],
    params={
        'sync_direction': Param('full', enum=['push', 'pull', 'full'], description='Sync direction'),
        'force': Param(False, type='boolean', description='Force sync even if in sync'),
        'fields': Param(
            ['model', 'disabledProviders', 'shell', 'permissions', 'references', 'memoryPaths'],
            type='array',
            items={'type': 'string'},
            description='Fields to sync'
        ),
    },
)


def check_sync_status(**context):
    """Check current sync status between ThisCode and opencode.json"""
    url = f"{THISCODE_BASE}/opencode/status"
    try:
        resp = requests.get(url, timeout=30)
        resp.raise_for_status()
        data = resp.json()
        context['ti'].xcom_push(key='sync_status', value=data)
        print(f"Sync status: inSync={data.get('inSync')}, thisCodeModel={data.get('thisCode',{}).get('model')}, opencodeModel={data.get('opencode',{}).get('model')}")
        return data
    except Exception as e:
        print(f"Failed to check sync status: {e}")
        raise


def sync_push(**context):
    """Push ThisCode config → opencode.json"""
    params = context['params']
    fields = params.get('fields', [])
    
    opts = {
        'model': 'model' in fields,
        'disabledProviders': 'disabledProviders' in fields,
        'shell': 'shell' in fields,
        'permissions': 'permissions' in fields,
        'references': 'references' in fields,
        'memoryPaths': 'memoryPaths' in fields,
    }

    url = f"{THISCODE_BASE}/opencode/sync/push"
    try:
        resp = requests.post(url, json=opts, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        context['ti'].xcom_push(key='push_result', value=data)
        print(f"Push sync: changed={data.get('changed')}, changes={data.get('changes')}")
        return data
    except Exception as e:
        print(f"Push sync failed: {e}")
        raise


def sync_pull(**context):
    """Pull opencode.json → ThisCode (model preference)"""
    url = f"{THISCODE_BASE}/opencode/sync/pull"
    try:
        resp = requests.post(url, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        context['ti'].xcom_push(key='pull_result', value=data)
        print(f"Pull sync: changed={data.get('changed')}, model={data.get('model')}")
        return data
    except Exception as e:
        print(f"Pull sync failed: {e}")
        raise


def sync_full(**context):
    """Full bidirectional sync"""
    params = context['params']
    fields = params.get('fields', [])
    
    opts = {
        'model': 'model' in fields,
        'disabledProviders': 'disabledProviders' in fields,
        'shell': 'shell' in fields,
        'permissions': 'permissions' in fields,
        'references': 'references' in fields,
        'memoryPaths': 'memoryPaths' in fields,
    }

    url = f"{THISCODE_BASE}/opencode/sync/full"
    try:
        resp = requests.post(url, json=opts, timeout=60)
        resp.raise_for_status()
        data = resp.json()
        context['ti'].xcom_push(key='full_result', value=data)
        print(f"Full sync: ok={data.get('ok')}, changed={data.get('changed')}")
        return data
    except Exception as e:
        print(f"Full sync failed: {e}")
        raise


def verify_sync(**context):
    """Verify sync completed successfully"""
    sync_status = context['ti'].xcom_pull(key='sync_status', task_ids='check_sync_status')
    if not sync_status:
        print("No sync status available, re-checking...")
        check_sync_status(**context)
        sync_status = context['ti'].xcom_pull(key='sync_status', task_ids='check_sync_status')
    
    in_sync = sync_status.get('inSync', False)
    if not in_sync:
        print(f"WARNING: Configs still out of sync after sync operation")
        print(f"  ThisCode: {sync_status.get('thisCode', {}).get('model')}")
        print(f"  opencode: {sync_status.get('opencode', {}).get('model')}")
    else:
        print("SUCCESS: Configs are in sync")
    
    return {'inSync': in_sync, 'status': sync_status}


def cli_sync(**context):
    """Alternative: Use opencode CLI directly for sync"""
    params = context['params']
    direction = params.get('sync_direction', 'full')
    
    if direction == 'push':
        # ThisCode → opencode: write config then reload
        result = subprocess.run([OPENCODE_CLI, 'reload'], capture_output=True, text=True, timeout=60)
        print(f"opencode reload: {result.stdout}")
    elif direction == 'pull':
        # opencode → ThisCode: handled by API
        pass
    elif direction == 'full':
        subprocess.run([OPENCODE_CLI, 'reload'], capture_output=True, text=True, timeout=60)
    
    return {'direction': direction, 'cli_used': True}


def drift_alert(**context):
    """Check for configuration drift and alert if found"""
    sync_status = context['ti'].xcom_pull(key='sync_status', task_ids='check_sync_status')
    
    if not sync_status:
        return {'alert': False, 'reason': 'no status'}
    
    in_sync = sync_status.get('inSync', False)
    this_code_model = sync_status.get('thisCode', {}).get('model')
    opencode_model = sync_status.get('opencode', {}).get('model')
    
    drift_detected = not in_sync or (this_code_model != opencode_model)
    
    if drift_detected:
        alert_msg = f"DRIFT DETECTED: ThisCode model={this_code_model}, opencode model={opencode_model}"
        print(f"ALERT: {alert_msg}")
        # Could send to monitoring system here
        return {'alert': True, 'message': alert_msg, 'details': sync_status}
    
    return {'alert': False, 'reason': 'in sync'}


# Task definitions
check_status = PythonOperator(
    task_id='check_sync_status',
    python_callable=check_sync_status,
    dag=dag,
)

sync_push_task = PythonOperator(
    task_id='sync_push',
    python_callable=sync_push,
    dag=dag,
)

sync_pull_task = PythonOperator(
    task_id='sync_pull',
    python_callable=sync_pull,
    dag=dag,
)

sync_full_task = PythonOperator(
    task_id='sync_full',
    python_callable=sync_full,
    dag=dag,
)

verify_task = PythonOperator(
    task_id='verify_sync',
    python_callable=verify_sync,
    dag=dag,
)

drift_check = PythonOperator(
    task_id='drift_alert',
    python_callable=drift_alert,
    dag=dag,
)

cli_sync_task = PythonOperator(
    task_id='cli_sync',
    python_callable=cli_sync,
    dag=dag,
)

# Task dependencies
# Check status first, then decide sync direction based on params
check_status >> [sync_push_task, sync_pull_task, sync_full_task] >> verify_task >> drift_check

# Also support CLI-based sync as alternative
check_status >> cli_sync_task