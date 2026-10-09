# 🌐 DEPLOYMENT WORKFLOW: LOCAL $\rightarrow$ CLOUD (MSAA Gen 3)
# Generated: 2026-09-21 20:49:00 (UTC+7)
# Agent: Sarah-Omni-Sync [FLASH MODE]

## 🛠️ 1. LOCAL STAGE (The Forge)
*   **Environment:** `C:\Users\User\airflow_migration_project`
*   **Action:** Refactor legacy DAGs $\rightarrow$ AF3 Standard.
*   **Validation:** `airflow_migration_scanner.py` $\rightarrow$ (Target: 0 Issues).
*   **State Store:** `migration_state.db` $\rightarrow$ `migration_logs/*.json`.

## 🚀 2. TRANSPORT STAGE (The Bridge)
*   **Method:** Git Push $\rightarrow$ Cloud Storage (GCS Bucket).
*   **Action:** Sync `/dags` folder $\rightarrow$ `gs://airflow-dags-bucket/dags/`.
*   **Config:** Update `airflow.cfg` $\rightarrow$ Cloud Storage paths.

## ☁️ 3. CLOUD STAGE (The Sky)
*   **Platform:** Google Cloud Composer 3 (MSAA Gen 3).
*   **Execution:** 
    1.  Airflow Scheduler detects new DAGs in GCS.
    2.  Parse DAGs $\rightarrow$ Validate AF3 Syntax.
    3.  Trigger `mep_maintenance_dag.py` $\rightarrow$ Health Check.

## 🔒 4. DOMAIN & NETWORK (The Perimeter)
*   **Domain:** `airflow.your-company-domain.com`
*   **Auth:** IAM Role $\rightarrow$ Service Account (Workload Identity).
*   **DNS:** Cloud DNS $\rightarrow$ Load Balancer $\rightarrow$ Airflow Web UI.

---

## 🐍 WHAT IS THIS? (THE CORE)
This is the **Automated Migration Pipeline**. It transforms local, raw, legacy code into a cloud-native, high-availability production system. 

**Local (Dev) $\rightarrow$ Cloud (Ops) $\rightarrow$ Domain (User)**
