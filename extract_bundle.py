"""Script to extract multiple files from a bundled text file.
It looks for markers like '--- FILE: path/to/file ---' and writes the following content to that path.
"""

import re
import os
from pathlib import Path

def extract_bundled_files(bundle_path: str):
    bundle_file = Path(bundle_path)
    if not bundle_file.exists():
        print(f"Error: Bundle file not found at {bundle_path}")
        return

    print(f"Reading bundle: {bundle_path}...")

    # Pattern to find the file markers
    # Matches: --- FILE: C:\path\to\file ---
    # Modified pattern to be more flexible with leading/trailing whitespace
    file_marker_pattern = re.compile(r'^\s*--- FILE: (.*?) ---\s*$', re.MULTILINE)

    # Use errors='ignore' or 'replace' to handle non-UTF-8 characters in the massive file
    try:
        content = bundle_file.read_text(encoding='utf-8', errors='ignore')
    except Exception as e:
        print(f"Critical error reading file: {e}")
        return

    # Find all markers and their positions
    matches = list(file_marker_pattern.finditer(content))

    if not matches:
        print("No file markers found in the bundle.")
        return

    for i in range(len(matches)):
        # Extract path from the marker
        file_path_str = matches[i].group(1).strip()
        file_path = Path(file_path_str)

        # Determine the start and end of the content for this file
        start_pos = matches[i].end()
        end_pos = matches[i+1].start() if i + 1 < len(matches) else len(content)

        file_content = content[start_pos:end_pos].strip()

        # Ensure the directory exists
        file_path.parent.mkdir(parents=True, exist_ok=True)

        # Write the content to the file
        try:
            file_path.write_text(file_content, encoding='utf-8')
            print(f"Extracted: {file_path}")
        except Exception as e:
            print(f"Failed to write {file_path}: {e}")

    print("\nExtraction complete!")

if __name__ == "__main__":
    BUNDLE_FILE = r"C:\Users\User\airflow_migration_project\gemini_all_code.txt"
    extract_bundled_files(BUNDLE_FILE)
