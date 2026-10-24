#!/usr/bin/env python3
"""Airflow DAG list - outputs to file to avoid encoding issues"""
import os
import json
import requests

# Set encoding before any imports that might output
os.environ['PYTHONIOENCODING'] = 'utf-8'

try:
    r = requests.get("http://127.0.0.1/api/control/dags", timeout=30)
    r.raise_for_status()
    data = r.json()
    dags = data.get('dags', [])
    result = {
        'ok': True,
        'total': len(dags),
        'dags': [{'dag_id': d.get('dag_id'), 'is_paused': d.get('is_paused')} for d in dags]
    }
    print(json.dumps(result, ensure_ascii=False))
except Exception as e:
    print(json.dumps({'ok': False, 'error': str(e)}, ensure_ascii=False))