from skill_loader import InfinitySkillLoader
from executor import InfinityExecutor
import os

class InfinityOrchestrator:
    def __init__(self):
        self.loader = InfinitySkillLoader()
        self.executor = InfinityExecutor()

    def run_skill(self, skill_name):
        """
        The main entry point to execute a skill from the .agents\skills repository.
        """
        print(f"🚀 Starting Infinity Execution for Skill: {skill_name}...")
        
        try:
            # 1. Load the skill definition (Metadata + Phases)
            skill_data = self.loader.load_skill(skill_name)
            meta = skill_data['metadata']
            phases = skill_data['phases']
            
            print(f"Skill Loaded: {meta.get('name', skill_name)}")
            print(f"Description: {meta.get('description', 'No description available')}")
            print("-" * 50)

            # 2. Iterate through phases and execute commands
            for phase in phases:
                title = phase['title']
                commands = phase['commands']
                print(f"\n📦 Entering Phase: {title}")
                
                for cmd in commands:
                    success, result = self.executor.execute(skill_name, title, cmd)
                    if not success:
                        print(f"❌ Command failed: {cmd}")
                        print(f"Error: {result}")
                        # Decide whether to stop or continue based on skill importance
                        # For now, we stop on any error to prevent data loss
                        print("🛑 Stopping execution to prevent potential data loss.")
                        return False
            
            print("\n✅ Skill execution completed successfully!")
            return True

        except Exception as e:
            print(f"💥 Orchestrator Error: {e}")
            return False

if __name__ == "__main__":
    # To run a specific skill, change the name here
    # Example: gcp-managed-airflow-migrations
    orchestrator = InfinityOrchestrator()
    
    # List available skills to help the user
    available = orchestrator.loader.list_available_skills()
    print(f"Available skills: {available}")
    
    # Try running the airflow migration skill
    target_skill = "gcp-managed-airflow-migrations"
    if target_skill in available:
        orchestrator.run_skill(target_skill)
    else:
        print(f"Skill {target_skill} not found.")
