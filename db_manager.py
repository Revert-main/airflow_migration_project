# Created: 2026-09-21 20:35:10 (UTC+7)
# Purpose: Manage SQLite database for migration tracking to optimize resource usage.

import sqlite3
import os
from datetime import datetime

class DBManager:
    def __init__(self, db_path="migration_state.db"):
        self.db_path = db_path
        self._init_db()

    def _get_connection(self):
        return sqlite3.connect(self.db_path)

    def _init_db(self):
        """Initialize the database schema."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            # Main table for tracking DAG migration status
            cursor.execute('''
                CREATE TABLE IF NOT EXISTS migration_tasks (
                    task_id TEXT PRIMARY KEY,
                    dag_id TEXT NOT NULL,
                    status TEXT NOT NULL,
                    last_updated DATETIME,
                    log_reference TEXT
                )
            ''')
            conn.commit()

    def update_task_status(self, task_id, dag_id, status, log_ref=None):
        """Update or insert the status of a migration task."""
        now = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('''
                INSERT INTO migration_tasks (task_id, dag_id, status, last_updated, log_reference)
                VALUES (?, ?, ?, ?, ?)
                ON CONFLICT(task_id) DO UPDATE SET
                    status=excluded.status,
                    last_updated=excluded.last_updated,
                    log_reference=excluded.log_reference
            ''', (task_id, dag_id, status, now, log_ref))
            conn.commit()

    def get_task_status(self, task_id):
        """Retrieve status for a specific task."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('SELECT status, log_reference FROM migration_tasks WHERE task_id = ?', (task_id,))
            return cursor.fetchone()

    def get_all_tasks(self):
        """Retrieve all tasks for reporting."""
        with self._get_connection() as conn:
            cursor = conn.cursor()
            cursor.execute('SELECT * FROM migration_tasks')
            return cursor.fetchall()
