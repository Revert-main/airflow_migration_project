import os
import re
import json
from datetime import datetime

class InfinitySkillLoader:
    def __init__(self, skills_root=r"C:\Users\User\airflow_migration_project\.agents\skills"):
        self.skills_root = skills_root

    def load_skill(self, skill_name):
        """
        Loads a skill based on its name by reading the SKILL.md file.
        """
        skill_path = os.path.join(self.skills_root, skill_name, "SKILL.md")
        if not os.path.exists(skill_path):
            raise FileNotFoundError(f"Skill '{skill_name}' not found at {skill_path}")

        with open(skill_path, 'r', encoding='utf-8') as f:
            content = f.read()

        # 1. Parse Metadata (Frontmatter)
        metadata = {}
        meta_match = re.search(r'^---\s*\n(.*?)\n---\s*\n', content, re.DOTALL | re.MULTILINE)
        if meta_match:
            meta_block = meta_match.group(1)
            for line in meta_block.split('\n'):
                if ':' in line:
                    k, v = line.split(':', 1)
                    metadata[k.strip()] = v.strip()

        # 2. Parse Phases and Commands
        # Look for "## Phase X: ..." and then extract bash/python blocks
        phases = []
        phase_blocks = re.split(r'## Phase \d+:', content)
        
        # The first element is metadata/intro, we skip it
        for block in phase_blocks[1:]:
            # Extract phase title
            lines = block.strip().split('\n')
            title = lines[0].strip() if lines else "Unknown Phase"
            
            # Extract code blocks (```bash ... ``` or ```query ... ```)
            commands = []
            code_blocks = re.findall(r'```(?:bash|python|query|powershell)\s*\n(.*?)\n```', block, re.DOTALL)
            for cb in code_blocks:
                # Split multiple commands in one block
                for cmd in cb.split('\n'):
                    if cmd.strip() and not cmd.startswith('#'):
                        commands.append(cmd.strip())
            
            phases.append({
                "title": title,
                "commands": commands
            })

        return {
            "metadata": metadata,
            "phases": phases
        }

    def list_available_skills(self):
        """Returns a list of all skill folders available."""
        if not os.path.exists(self.skills_root):
            return []
        return [d for d in os.listdir(self.skills_root) if os.path.isdir(os.path.join(self.skills_root, d))]

if __name__ == "__main__":
    loader = InfinitySkillLoader()
    try:
        skills = loader.list_available_skills()
        print(f"Available Skills: {skills}")
        if skills:
            test_skill = skills[0]
            print(f"Loading test skill: {test_skill}...")
            data = loader.load_skill(test_skill)
            print(json.dumps(data, indent=4))
    except Exception as e:
        print(f"Error: {e}")
