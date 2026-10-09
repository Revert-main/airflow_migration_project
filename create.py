import os
import sys
from google.cloud import bigquery

def create_dag(dag_name):
    """Scaffolds a new DAG file in the dags/ directory."""
    dag_filename = f"{dag_name}.py" if not dag_name.endswith('.py') else dag_name
    dag_path = os.path.join("dags", dag_filename)
    
    if os.path.exists(dag_path):
        print(f"Error: DAG file '{dag_path}' already exists.")
        return

    content = f'''
from airflow import DAG
from datetime import datetime

with DAG(
    dag_id='{dag_name}',
    start_date=datetime(2026, 1, 1),
    schedule_interval='@daily',
    catchup=False
) as dag:
    # TODO: Add your tasks here
    pass
'''
    with open(dag_path, 'w') as f:
        f.write(content)
    print(f"Successfully created new DAG template at: {dag_path}")

def download_data(table_id, output_path):
    """Downloads a BigQuery table to a local CSV file."""
    client = bigquery.Client()
    query = f"SELECT * FROM `{table_id}` LIMIT 1000"
    print(f"Downloading data from {table_id}...")
    df = client.query(query).to_dataframe()
    df.to_csv(output_path, index=False)
    print(f"Successfully saved data to: {output_path}")

if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Usage: python create.py [dag|download] <args>")
    elif sys.argv[1] == "dag" and len(sys.argv) == 3:
        create_dag(sys.argv[2])
    elif sys.argv[1] == "download" and len(sys.argv) == 4:
        download_data(sys.argv[2], sys.argv[3])
    else:
        print("Invalid arguments.")