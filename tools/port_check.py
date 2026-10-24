#!/usr/bin/env python3
"""Check all expected ports"""
import socket
import sys

ports = {
    80: "Portal (chocolate)",
    5000: "Infinity API",
    8022: "Mode Chat",
    8081: "WSL Portal Proxy",
    8088: "LAN Portproxy",
    8091: "Airflow API (WSL)",
    8180: "AMD LLM (llama-server)",
    8788: "WhatIsThis",
    4096: "OpenCode Gateway",
    4099: "ThisCode (registered)",
    5433: "PostgreSQL (WSL)",
    6379: "Redis (WSL)",
}

print("=== Port Check ===")
all_ok = True
for port, label in ports.items():
    try:
        sock = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        sock.settimeout(3)
        result = sock.connect_ex(('127.0.0.1', port))
        sock.close()
        status = "OPEN" if result == 0 else "CLOSED"
        if result != 0:
            all_ok = False
        print(f"  {port:5d} {label}: {status}")
    except Exception as e:
        print(f"  {port:5d} {label}: ERROR - {e}")
        all_ok = False

print(f"\nOverall: {'ALL OPEN' if all_ok else 'SOME CLOSED'}")
sys.exit(0 if all_ok else 1)