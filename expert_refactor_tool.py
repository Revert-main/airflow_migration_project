import os
import sys
import re
import logging
from datetime import datetime

LOG_FILE = r"F:\Users\User\airflow_migration_project\expert_refactor_detail.log"
logging.basicConfig(
    filename=LOG_FILE,
    level=logging.INFO,
    format='%(asctime)s - %(levelname)s - %(message)s',
    encoding='utf-8'
)

class AirflowExpertRefactor:
    def __init__(self, dags_dir):
        self.dags_dir = dags_dir
        self.rules = [
            (r"from airflow\.operators\.bash_operator import BashOperator", "from airflow.operators.bash import BashOperator"),
            (r"from airflow\.operators\.python_operator import PythonOperator", "from airflow.operators.python import PythonOperator"),
            (r"from airflow\.providers\.google\.cloud\.operators\.bigquery import BigQueryOperator", "from airflow.providers.google.cloud.operators.bigquery import BigQueryExecuteQueryOperator"),
            (r"from airflow\.operators\.dummy_operator import DummyOperator", "from airflow.operators.empty import EmptyOperator"),
            (r"DummyOperator\(", "EmptyOperator("),
            (r"BashOperator\(", "BashOperator("),
            (r"PythonOperator\(", "PythonOperator("),
        ]

    def refactor_file(self, file_path):
        try:
            with open(file_path, "r", encoding="utf-8") as f:
                content = f.read()
            original_content = content
            for pattern, replacement in self.rules:
                content = re.sub(pattern, replacement, content)
            if "# Refactored by Expert-AI-Engine v1.0" not in content:
                content = f"# Refactored by Expert-AI-Engine v1.0\n# Refactor Date: {datetime.now()}\n" + content
            if content != original_content:
                with open(file_path, "w", encoding="utf-8") as f:
                    f.write(content)
                return True, "Updated imports and operators to Airflow 3.x"
            return False, "Already up to date"
        except Exception as e:
            return False, f"Error: {str(e)}"

    def run(self):
        if not os.path.exists(self.dags_dir):
            logging.error(f"DAGs directory not found: {self.dags_dir}")
            return "Directory not found"
        files = [f for f in os.listdir(self.dags_dir) if f.endswith(".py")]
        results = []
        for filename in files:
            path = os.path.join(self.dags_dir, filename)
            success, msg = self.refactor_file(path)
            # Remove emoji for Windows CMD compatibility
            status = "[OK]" if success else "[SKIP]"
            results.append(f"{status} {filename}: {msg}")
            logging.info(f"File {filename} - Success: {success} - {msg}")
        return "\n".join(results) if results else "No Python files found in dags folder."

if __name__ == "__main__":
    engine = AirflowExpertRefactor(r"F:\Users\User\airflow_migration_project\dags")
    print(engine.run())
