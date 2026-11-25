"""Example migration DAG -- TaskFlow refactor of the original BashOperator example."""
__version__ = "1.0.0"


# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.592027
# Refactored by Expert AI
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow.sdk import dag, task
from airflow.providers.standard.operators.bash import BashOperator
from datetime import datetime

# Refactored DAG using TaskFlow API for better maintainability
@dag(
    dag_id='example_migration_dag',
    default_args={'owner': 'admin'},
    start_date=datetime(2025, 1, 1),
    schedule=None,
    catchup=False,
)
def example_migration_dag():

    # Using TaskFlow API for task definition
    @task
    def print_message():
        print("Hello, Migration!")

    # Alternatively, keep BashOperator if needed, but in a cleaner structure
    sample_task = BashOperator(
        task_id='sample_task',
        bash_command='echo "Hello, Migration!"'
    )

    print_message() >> sample_task

# Invoke the DAG
example_migration_dag()