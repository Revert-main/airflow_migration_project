#!/usr/bin/env python3
"""Models list - uses ThisCode endpoint to avoid auth issues"""
import os
import json
import requests

os.environ['PYTHONIOENCODING'] = 'utf-8'

try:
    r = requests.get("http://127.0.0.1/thiscode/opencode/models", timeout=30)
    r.raise_for_status()
    data = r.json()
    models = data.get('models', [])
    count = data.get('count', len(models))
    
    free_count = sum(1 for m in models if 'free' in m.lower() or 'opencode/' in m)
    paid_count = count - free_count
    
    result = {
        'ok': True,
        'total': count,
        'free': free_count,
        'paid': paid_count,
        'models': [{'name': m.strip(), 'free': 'free' in m.lower() or 'opencode/' in m} for m in models]
    }
    print(json.dumps(result, ensure_ascii=False))
except Exception as e:
    print(json.dumps({'ok': False, 'error': str(e)}, ensure_ascii=False))