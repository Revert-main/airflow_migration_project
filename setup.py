from setuptools import setup, find_packages

setup(
    name="this-project",
    version="0.1.0",
    packages=find_packages(),
    install_requires=[
        "apache-airflow",
    ],
    author="User",
    description="Project for migrating Airflow workflows",
)
