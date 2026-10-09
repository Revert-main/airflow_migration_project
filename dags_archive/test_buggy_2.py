# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-21 19:48:50.593475
# Last Updated: 2025-05-21 19:15 (UTC)
from airflow import DAG
from airflow.sdk import Asset
from airflow.providers.standard.operators.python import PythonOperator
from datetime import datetime

with DAG('test_buggy_dag_2', start_date=datetime(2023, 1, 1), schedule='@daily') as dag:
    # Asset used for AF3
    my_asset = Asset("s3://bucket/file.csv") 
    
    def my_func(**context):
        # logical_date replacement used
        print(context.get('logical_date'))

    t1 = PythonOperator(task_id='py_task', python_callable=my_func)
