import os
from datetime import datetime, timedelta, timezone

TZ_UTC_MINUS_5 = timezone(timedelta(hours=-5))
TZ_UTC_PLUS_7 = timezone(timedelta(hours=7))
MAX_FILE_BYTES = 1 * 1024 * 1024  # skip files larger than 1 MB

def update_all_code():
    root_dir = r"F:\Users\User\airflow_migration_project"
    output_file = os.path.join(root_dir, "gemini_all_code.txt")
    
    # Folders and files to ignore
    ignore_dirs = {'.venv', '.git', '__pycache__', '.agents', '.ai_memory', 'blobs', 'extra_storage', 'js-code-sandbox', 'manifests', 'data', 'infinity_memory', 'generated_modes'}
    ignore_files = {'gemini_all_code.txt', 'run_shell_command__call_870086.txt'}
    allowed_exts = {'.py', '.ps1', '.bat', '.json', '.md', '.txt', '.log'}

    now = datetime.now(TZ_UTC_MINUS_5).strftime('%Y-%m-%d %H:%M:%S UTC-5')
    now_plus7 = datetime.now(TZ_UTC_PLUS_7).strftime('%Y-%m-%d %H:%M:%S UTC+7')
    print(f"START Starting Infinity Update of {output_file}...")
    
    with open(output_file, 'w', encoding='utf-8') as outfile:
        outfile.write(f"=== PROJECT FULL CODE DUMP - LAST UPDATED: {now} / {now_plus7} ===\n")
        outfile.write(f"Root Directory: {root_dir}\n")
        outfile.write("="*50 + "\n\n")

        for root, dirs, files in os.walk(root_dir):
            # Filter out ignored directories
            dirs[:] = [d for d in dirs if d not in ignore_dirs]
            
            for file in files:
                if file in ignore_files:
                    continue
                
                ext = os.path.splitext(file)[1].lower()
                if ext in allowed_exts:
                    file_path = os.path.join(root, file)
                    relative_path = os.path.relpath(file_path, root_dir)
                    
                    try:
                        if os.path.getsize(file_path) > MAX_FILE_BYTES:
                            print(f"SKIP Large file skipped: {relative_path} ({os.path.getsize(file_path)} bytes)")
                            continue
                    except OSError as e:
                        print(f"ERROR Could not stat {relative_path}: {e}")
                        continue
                    
                    try:
                        with open(file_path, 'r', encoding='utf-8', errors='ignore') as infile:
                            content = infile.read()
                            outfile.write(f"FILE: {relative_path}\n")
                            outfile.write("-" * 40 + "\n")
                            outfile.write(content)
                            outfile.write("\n\n" + "="*50 + "\n\n")
                    except Exception as e:
                        print(f"ERROR Could not read {relative_path}: {e}")

    print("SUCCESS [SUCCESS] gemini_all_code.txt has been synchronized to the current state.")

if __name__ == "__main__":
    update_all_code()
