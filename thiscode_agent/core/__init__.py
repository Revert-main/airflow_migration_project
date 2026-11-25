"""
ThisCode Agent Core — Factory-level coding agent system
=========================================================

A production-grade, self-updating coding agent that:
- Works on Windows and Linux (Mint/WSL)
- Scans localhost on both machines
- Manages models, skills, and certifications
- Provides API for programmatic access
- Supports cross-machine file/memory access
- Self-updates with memory persistence
- Deep system access (hidden files, safe mode, etc.)
- Bot-accessible interface

Architecture:
- core/          - Main agent logic, lifecycle, config
- models/        - Model management (local, remote, free, paid)
- skills/        - Skill system (install, update, compose)
- api/           - REST API for external/bot access
- scanner/       - Localhost scanner (Windows + Mint)
- memory/        - Distributed memory with tiers
- certification/ - Program/file/tool certification
- bootstrap/     - Installer, self-update, memory selection
- web_ui/        - Visual pipeline designer (node editor)
- cross_machine/ - Windows<->Mint sync and access

Naming convention: All components use "Synthetix" prefix for uniqueness
"""

from .agent import SynthetixAgent, create_agent
from .config import SynthetixConfig, MachineConfig, MachineType, MemoryTier
from .lifecycle import SynthetixLifecycle, create_lifecycle
from .registry import SynthetixRegistry, Component, ComponentType, ComponentStatus, create_registry

__all__ = [
    'SynthetixAgent',
    'create_agent',
    'SynthetixConfig',
    'MachineConfig', 
    'MachineType',
    'MemoryTier',
    'SynthetixLifecycle',
    'create_lifecycle',
    'SynthetixRegistry',
    'Component',
    'ComponentType',
    'ComponentStatus',
    'create_registry',
]

__version__ = '2.0.0'
__codename__ = 'Synthetix'