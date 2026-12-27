import os
import subprocess
from datetime import datetime

class DAGManager:
    def __init__(self, dags_path):
        self.dags_path = dags_path
        self.report_file = "migration_report.md"

    def clear_screen(self):
        os.system('cls' if os.name == 'nt' else 'clear')

    def get_files_by_type(self):
        files = os.listdir(self.dags_path)
        categories = {
            "DAGs (.py)": [f for f in files if f.endswith('.py')],
            "Documents (.md)": [f for f in files if f.endswith('.md')],
            "Configs/Others": [f for f in files if not f.endswith(('.py', '.md'))]
        }
        return categories

    def run_scanner(self):
        print("\n🔍 Running Migration Scanner...")
        try:
            result = subprocess.run(
                ['python', 'airflow_migration_scanner.py', self.dags_path],
                capture_output=True, text=True, encoding='utf-8'
            )
            return result.stdout
        except Exception as e:
            return f"Error running scanner: {e}"

    def quick_fix_schedule(self, filename):
        path = os.path.join(self.dags_path, filename)
        with open(path, 'r', encoding='utf-8') as f:
            content = f.read()
        
        if 'schedule_interval=' in content:
            new_content = content.replace('schedule_interval=', 'schedule=')
            with open(path, 'w', encoding='utf-8') as f:
                f.write(new_content)
            return True
        return False

    def show_menu(self):
        while True:
            self.clear_screen()
            print("="*50)
            print(f"🚀 AIRFLOW MIGRATION WORKSPACE MANAGER")
            print(f"📅 Date: {datetime.now().strftime('%Y-%m-%d %H:%M:%S')}")
            print("="*50)
            
            categories = self.get_files_by_type()
            for cat, files in categories.items():
                print(f"\n📁 {cat}:")
                for f in files:
                    print(f"  - {f}")

            print("\n" + "="*50)
            print("🛠 TOOLS:")
            print("1. [Check-up] Run Migration Scanner")
            print("2. [Quick-Fix] Auto-fix 'schedule_interval' in a file")
            print("3. [Report] Open migration_report.md")
            print("0. Exit")
            print("="*50)
            
            choice = input("\nSelect an option: ")
            
            if choice == '1':
                print(self.run_scanner())
                input("\nPress Enter to return to menu...")
            elif choice == '2':
                file_to_fix = input("Enter filename to fix (e.g. test_buggy_1.py): ")
                if file_to_fix in categories["DAGs (.py)"]:
                    if self.quick_fix_schedule(file_to_fix):
                        print(f"✅ Successfully updated {file_to_fix}!")
                    else:
                        print("❌ No 'schedule_interval' found in this file.")
                else:
                    print("❌ Invalid filename.")
                input("\nPress Enter to return to menu...")
            elif choice == '3':
                os.startfile(self.report_file) if os.name == 'nt' else print("Please open report manually.")
            elif choice == '0':
                break

if __name__ == "__main__":
    # Adjust path to your dags folder
    manager = DAGManager(dags_path=r"C:\Users\User\airflow_migration_project\dags")
    manager.show_menu()
