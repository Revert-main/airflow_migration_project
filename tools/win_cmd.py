#!/usr/bin/env python3
"""Win command - show top processes by memory"""
import os
import json
import psutil

os.environ['PYTHONIOENCODING'] = 'utf-8'

try:
    procs = []
    for p in psutil.process_iter(['pid', 'name', 'memory_info']):
        try:
            info = p.info
            if info['memory_info']:
                procs.append({
                    'pid': info['pid'],
                    'name': info['name'] or 'unknown',
                    'memory_mb': round(info['memory_info'].rss / 1024 / 1024, 1)
                })
        except (psutil.NoSuchProcess, psutil.AccessDenied):
            pass
    
    procs.sort(key=lambda x: x['memory_mb'], reverse=True)
    top10 = procs[:10]
    
    result = {'ok': True, 'processes': top10}
    print(json.dumps(result, ensure_ascii=False))
except Exception as e:
    print(json.dumps({'ok': False, 'error': str(e)}, ensure_ascii=False))