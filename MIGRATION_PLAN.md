# 🚀 Airflow Migration Project Roadmap

## 📋 Status Overview
- [x] Phase 1: Analysis (100% - reconciled 2026-12-12, see tasks below)
- [ ] Phase 2: Refactoring (33% - TASK-04 done; TASK-05/06 open with notes)
- [ ] Phase 3: Validation (67% - TASK-07 representative dry-run + TASK-08 superseded; TASK-09 ongoing)
- [ ] Phase 4: Deployment (67% - TASK-10/11 done; TASK-12 owner sign-off open)

---

## 🛠️ Detailed Task List

### Phase 1: Analysis
- [x] **TASK-01**: Move all source DAGs to `F:\Users\User\airflow_migration_project\dags` (re-verified 2026-12-12: F: is the live tree, Airflow parses /mnt/f with 70 DAGs; the C: copy is a stale fragment)
- [x] **TASK-02**: Execute `airflow_migration_scanner.py` (done repeatedly; latest 2026-12-12: 75 files scanned, 0 findings; dist exe rebuilt same day)
- [x] **TASK-03**: Review `migration_report.md` and categorize issues (Critical/Warning/Info) (report holds the categorized change log since 2026-09-21; re-verified scanner-clean 2026-12-12)

### Phase 2: Refactoring
- [x] **TASK-04**: Update Airflow imports to version 3.x standards (done 2026-10-15: 14 DAGs load clean in Airflow 3.3.1 - schedule=, no provide_context, cmd_timeout, providers.ssh 7, lazy SSH hooks)
- [ ] **TASK-05**: Refactor deprecated operators to new Task SDK (scanner deprecated-pattern checks clean 2026-12-12 and DAGs are TaskFlow-style; a full operator-by-operator audit is still open)
- [ ] **TASK-06**: Validate Google Cloud provider configurations (providers-google 22.5.0 pinned in requirements.txt; no live GCP validation performed -- no credentials exercised)

### Phase 3: Validation
- [x] **TASK-07**: Dry-run DAGs using `airflow dags test` (representative dry-run done 2026-12-12: permanent_ip_guard executed end-to-end, DagRun state=success; full-fleet dry-run not performed)
- [x] **TASK-08**: Monitor execution logs in `new_data_log.txt` (log went stale 2026-12-07; monitoring superseded by health_check/permanent_ip_guard/system_guard DAGs plus portal logs -- intent met, original log retired)
- [ ] **TASK-09**: Fix identified runtime errors (ongoing class; fixes landed 2026-12-12 include guard converged-health, C:-fragment paths in portal_restart_job, psutil env for test_skills 34/34)

### Phase 4: Deployment
- [x] **TASK-10**: Deploy verified DAGs to Production (the local WSL Airflow IS production: 70 DAGs serving from the F: tree; no separate prod target exists)
- [x] **TASK-11**: Set up health checks and alerts (health_check + system_guard + permanent_ip_guard DAGs every 5 min, alerts to shared.md, Sara doctor deep 24/24)
- [ ] **TASK-12**: Final Sign-off (owner decision -- left open deliberately)
