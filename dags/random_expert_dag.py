"""Expert-level Airflow 3.x demo DAG -- TaskFlow API with dynamic mapping."""
__version__ = "1.0.0"


# Refactored by Expert-AI-Engine v1.0
# Refactor Date: 2026-09-22 03:34:20.063749
# Created: 2026-09-21 21:20:00 (UTC+7)
# Purpose: Expert-level Airflow 3.x demonstration DAG featuring TaskFlow API and Dynamic Mapping.

from airflow.sdk import dag, task
from airflow.task.trigger_rule import TriggerRule
from datetime import datetime, timedelta
import random
import logging

# Simulation of a high-performance data pipeline
@dag(
    dag_id='expert_random_pipeline_v3',
    start_date=datetime(2026, 9, 21),
    schedule='@hourly',
    catchup=False,
    tags=['expert', 'af3', 'dynamic'],
    default_args={
        'owner': 'sarah_ai',
        'retries': 3,
        'retry_delay': timedelta(minutes=5),
    }
)
def la_migration_demo():
    
    @task
    def fetch_source_configs():
        """Simulates fetching a list of data sources dynamically."""
        sources = ['api_sales', 'api_users', 'db_inventory', 's3_logs', 'gcs_metrics']
        logging.info(f"Dynamically discovered sources: {sources}")
        return sources

    @task(retry_exponential_backoff=True)
    def extract_data(source: str):
        """Simulates data extraction with exponential backoff for resilience."""
        logging.info(f"Extracting data from {source}...")
        # Simulating a random fail to test Airflow's retry mechanism
        if random.random() < 0.1:
            raise RuntimeError(f"Connection timeout for {source}!")
        
        data_payload = f"Payload_from_{source}_{random.randint(1000, 9999)}"
        return {"source": source, "payload": data_payload, "status": "extracted"}

    @task
    def transform_data(extracted_item: dict):
        """Applies business logic transformation."""
        source = extracted_item['source']
        payload = extracted_item['payload'].upper()
        logging.info(f"Transforming {source}: {payload}")
        return f"TRANSFORMED_{payload}"

    @task(trigger_rule=TriggerRule.ALL_DONE)
    def load_to_warehouse(transformed_list: list):
        """Final load stage aggregating all dynamic results."""
        logging.info(f"Loading {len(transformed_list)} items into BigQuery...")
        for item in transformed_list:
            logging.info(f"Inserting: {item}")
        return "LOAD_COMPLETE"

    # --- Pipeline Flow ---
    # 1. Get sources
    configs = fetch_source_configs()
    
    # 2. Dynamic Task Mapping: create an extract task for each source
    extracted_data = extract_data.expand(source=configs)
    
    # 3. Dynamic Task Mapping: transform each extracted item
    transformed_data = transform_data.expand(extracted_item=extracted_data)
    
    # 4. Aggregate and Load
    load_to_warehouse(transformed_data)

# Instantiate the DAG
la_migration_demo()
