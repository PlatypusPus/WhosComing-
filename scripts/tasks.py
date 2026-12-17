"""Everyday tasks: python scripts/tasks.py setup|dev-backend|dev-frontend|test|build|validate

Also holds the helpers shared by the other scripts. Standard library only.
"""

import os
import shutil
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
BACKEND = ROOT / "backend"
FRONTEND = ROOT / "frontend"
BUILD = ROOT / "build"
VENV_PYTHON = BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
REGION = "ap-southeast-2"


def run(*command, cwd=ROOT, env=None, capture=False):
    """Run a command and stop the whole script if it fails."""
    name = str(command[0])
    program = shutil.which(name)  # also finds npm.cmd on Windows
    if not program:
        sys.exit(f"Cannot find {name}. Is it installed, and has setup been run?")
    print("$", " ".join(map(str, command)), flush=True)
    result = subprocess.run(
        [program, *map(str, command[1:])],
        cwd=cwd,
        env={**os.environ, **(env or {})},
        stdout=subprocess.PIPE if capture else None,
        text=True,
    )
    if result.returncode:
        sys.exit(f"Stopped: {name} failed with code {result.returncode}.")
    return result.stdout


def setup():
    if not VENV_PYTHON.exists():
        run("uv", "venv", "--python", "3.13", ".venv", cwd=BACKEND)
    run("uv", "pip", "install", "--python", VENV_PYTHON, "-r", "requirements-dev.txt", cwd=BACKEND)
    run("npm", "ci", cwd=FRONTEND)


def dev_backend():
    run(VENV_PYTHON, "-m", "uvicorn", "app.main:app", "--reload", "--port", "8000", cwd=BACKEND)


def dev_frontend():
    run("npm", "run", "dev", cwd=FRONTEND)


def test():
    run(VENV_PYTHON, "-m", "pytest", cwd=BACKEND)
    run("npm", "test", cwd=FRONTEND)


def build_website(api_url=None):
    # VITE_FAKE is cleared so that a real build never shows sample data.
    env = {"VITE_FAKE": "", **({"VITE_API_URL": api_url} if api_url else {})}
    run("npm", "run", "build", cwd=FRONTEND, env=env)


def build():
    from build_backend import build_backend

    build_backend()
    build_website()


def validate():
    templates = sorted((ROOT / "infra").glob("*.yaml"))
    run("uvx", "cfn-lint@1.63.0", "--regions", REGION, "--template", *templates)
    print("Templates are valid.")


TASKS = {
    "setup": setup,
    "dev-backend": dev_backend,
    "dev-frontend": dev_frontend,
    "test": test,
    "build": build,
    "validate": validate,
}

if __name__ == "__main__":
    if len(sys.argv) != 2 or sys.argv[1] not in TASKS:
        sys.exit(__doc__)
    try:
        TASKS[sys.argv[1]]()
    except KeyboardInterrupt:
        pass
