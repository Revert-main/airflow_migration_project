# Created: 2026-09-21 23:00:00 (UTC+7)
# Purpose: Sentry Monitor - The Watchman of the Airflow Ecosystem.
# Capability: Real-time file monitoring and integrity validation.

import os
import time
from datetime import datetime
from nexus_core import NexusCore

class SentryMonitor:
    def __init__(self):
        self.nexus = NexusCore()
        self.watch_list = ["C:\\Users\\User\\airflow_migration_project\\dags", 
                           "C:\\Users\\User\\airflow_migration_project\\mep_proto"]

    def scan_for_anomalies(self):
        """Scans for unexpected file changes or missing core components."""
        print(f"🔍 [SENTRY] Scanning at {datetime.now().strftime('%H:%M:%S')}...")
        pulse = self.nexus.system_pulse_check()
        
        errors = [name for name, status in pulse.items() if status == "❌ MISSING"]
        
        if errors:
            print(f"🚨 [ALERT] Anomalies detected: {errors}")
            # Trigger auto-evolution
            os.system("powershell -ExecutionPolicy Bypass -File C:\\Users\\User\\airflow_migration_project\\auto_evolve.ps1")
        else:
            print("✅ [SENTRY] All systems nominal. Perimeter secure.")

    def run_forever(self):
        """Continuous monitoring loop (Simulation)."""
        print("📡 [SENTRY] Monitoring active. Infinity Mode engaged.")
        try:
            while True:
                self.scan_for_anomalies()
                time.sleep(60) # Scan every minute
        except KeyboardInterrupt:
            print("🛑 [SENTRY] Monitoring paused.")

if __name__ == "__main__":
    sentry = SentryMonitor()
    sentry.scan_for_anomalies() # Single run for verification
