"""Generate temporary declarations to check both live API contracts."""

import argparse
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
TYPES = ROOT / "frontend/src/shared/api"
SERVICE = ROOT / "docs/product/plan/openapi-service.yaml"


def generate(schema, target):
    subprocess.run(
        [ROOT / "frontend/node_modules/.bin/openapi-typescript", schema, "-o", target],
        check=True,
        cwd=ROOT,
    )


def compare(generated, tracked):
    if generated.read_bytes() != tracked.read_bytes():
        raise SystemExit(f"Contract drift in {tracked.relative_to(ROOT)}. Run make contract")


def check(directory):
    schema = directory / "openapi.json"
    subprocess.run(
        [
            os.environ.get("UV", "uv"),
            "run",
            "--directory",
            ROOT / "backend",
            "--frozen",
            "python",
            "manage.py",
            "export_contract",
            schema,
            "--settings=config.test_settings",
        ],
        check=True,
    )
    compare(schema, ROOT / "contracts/openapi.json")
    for source, name in [(schema, "schema.d.ts"), (SERVICE, "service.d.ts")]:
        generate(source, directory / name)
        compare(directory / name, TYPES / name)
    print("Both API contracts and TypeScript declarations match")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--write-service", action="store_true")
    if parser.parse_args().write_service:
        generate(SERVICE, TYPES / "service.d.ts")
    else:
        with tempfile.TemporaryDirectory() as temporary:
            check(Path(temporary))
