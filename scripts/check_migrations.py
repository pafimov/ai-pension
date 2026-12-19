"""Existing migrations in the review base must survive unmodified."""

import re
import subprocess
import sys
from pathlib import Path


def main(base):
    if not re.fullmatch(r"[a-f0-9]{40}|[a-f0-9]{64}", base):
        raise SystemExit("BASE_SHA must be a full Git commit ID")
    changed = subprocess.check_output(
        [
            "git",
            "diff",
            "--no-renames",
            "--diff-filter=MDT",
            "--name-only",
            base,
            "--",
            "backend/*/migrations/*.py",
        ],
        cwd=Path(__file__).resolve().parents[1],
        text=True,
    )
    if changed:
        raise SystemExit(
            f"Create a new migration. Existing migrations changed since {base}:\n{changed}"
        )
    print(f"Existing migrations match {base}")


if __name__ == "__main__":
    main(sys.argv[1])
