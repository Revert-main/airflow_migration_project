# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592811
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk.definitions.taskgroup import TaskGroup # FIXED: Updated to Airflow 3 SDK path
from airflow.providers.standard.operators.bash import BashOperator # FIXED: Updated to standard provider path
from datetime import datetime

# BUG 3: 'schedule_interval' is deprecated in favor of 'schedule' in newer versions
with DAG(
    'migration_test_buggy',
    start_date=datetime(2023, 1, 1),
    schedule='@daily', # FIXED: Used 'schedule' instead of 'schedule_interval' 
    catchup=False
) as dag:

    t1 = BashOperator(
        task_id='start_task',
        bash_command='echo "Starting migration test..."',
    )

    # Testing TaskGroup compatibility
    with TaskGroup(group_id='buggy_group') as tg:
        t2 = BashOperator(
            task_id='subtask_1',
            bash_command='echo "Inside buggy group"',
        )
        t3 = BashOperator(
            task_id='subtask_2',
            bash_command='echo "Another buggy subtask"',
        )
        t2 >> t3

    t1 >> tg
