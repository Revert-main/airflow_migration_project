import os
from google.cloud import bigquery, storage
from google.cloud import resourcemanager_v3
import google.auth

def root_everything():
    # Use Application Default Credentials (ADC)
    # No more hardcoded key path!
    base_dump_dir = r"F:\Users\User\airflow_migration_project\google_cloud_dump"
    
    try:
        credentials, project_id = google.auth.default()
        print(f"🔑 Authenticated using ADC. Project: {project_id}")
    except Exception as e:
        print(f"❌ ADC Authentication failed: {e}")
        print("Please run 'gcloud auth application-default login' in your terminal.")
        return

    # 1. Root BigQuery
    try:
        bq_client = bigquery.Client(credentials=credentials, project=project_id)
        bq_dir = os.path.join(base_dump_dir, "bigquery")
        os.makedirs(bq_dir, exist_ok=True)
        
        datasets = bq_client.list_datasets()
        for dataset in datasets:
            ds_id = dataset.dataset_id
            ds_dir = os.path.join(bq_dir, ds_id)
            os.makedirs(ds_dir, exist_ok=True)
            
            tables = bq_client.list_tables(ds_id)
            for table in tables:
                # Root Schema
                t_obj = bq_client.get_table(table.reference)
                schema_path = os.path.join(ds_dir, f"{table.table_id}_schema.json")
                with open(schema_path, 'w') as f:
                    f.write(str(t_obj.schema))
                print(f"Rooted Schema: {table.table_id}")
    except Exception as e:
        print(f"BQ Error: {e}")

    # 2. Root Cloud Storage
    try:
        storage_client = storage.Client(credentials=credentials, project=project_id)
        gcs_dir = os.path.join(base_dump_dir, "storage")
        os.makedirs(gcs_dir, exist_ok=True)
        
        buckets = storage_client.list_buckets()
        for bucket in buckets:
            b_dir = os.path.join(gcs_dir, bucket.name)
            os.makedirs(b_dir, exist_ok=True)
            blobs = bucket.list_blobs()
            for blob in blobs:
                dest_path = os.path.join(b_dir, blob.name)
                os.makedirs(os.path.dirname(dest_path), exist_ok=True)
                blob.download_to_filename(dest_path)
                print(f"Rooted Blob: {blob.name}")
    except Exception as e:
        print(f"GCS Error: {e}")

    print("\n✅ All available GCP resources have been rooted using ADC.")

if __name__ == "__main__":
    root_everything()

