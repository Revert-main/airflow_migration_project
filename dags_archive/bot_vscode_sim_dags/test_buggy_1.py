# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593146
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.providers.standard.operators.bash import BashOperator
from airflow.sdk.definitions.taskgroup import TaskGroup
from datetime import datetime

with DAG('test_buggy_dag_1', start_date=datetime(2023, 1, 1), schedule='@daily') as dag:
    t1 = BashOperator(task_id='task1', bash_command='echo hello')
    
    # TaskGroup used instead of removed operator
    with TaskGroup(group_id='subdag_task') as subdag_group:
        t2 = BashOperator(task_id='subtask1', bash_command='echo subdag')

    t1 >> subdag_group 
