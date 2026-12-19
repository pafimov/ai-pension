"""Check reviewed public hosts, package/image registries and private-key material.

This is a portability guard, not a replacement for a dedicated secret scanner.
Adding a provider requires reviewing and extending the allowlist explicitly.
"""

import argparse
import os
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parents[1]
skip = {
    ".git",
    ".venv",
    "node_modules",
    "dist",
    "__pycache__",
    ".pytest_cache",
    ".mypy_cache",
    ".ruff_cache",
    "artifacts",
    "test-results",
    "playwright-report",
}
public_hosts = {
    "docs.astral.sh",
    "docs.djangoproject.com",
    "eslint.org",
    "files.pythonhosted.org",
    "fincult.info",
    "github.com",
    "opencollective.com",
    "pypi.org",
    "react.dev",
    "registry.npmjs.org",
    "sfr.gov.ru",
    "tidelift.com",
    "www.nalog.gov.ru",
}
reference_hosts_by_file = {
    "docs/adr/004-onboarding-preview.md": {"www.cbr.ru"},
    "docs/product/stage-0/design-references.md": {
        "cdn.projectionlab.com",
        "designsystem.digital.gov",
        "developers.openai.com",
        "eng.wealthfront.com",
        "projectionlab.com",
        "www.betterment.com",
        "www.moneyhelper.org.uk",
        "www.schwab.com",
        "www.wealthfront.com",
    },
    "docs/product/customer-experience.md": {
        "design-system.service.gov.uk",
        "developers.openai.com",
        "digital.gov",
        "gss.civilservice.gov.uk",
        "playwright.dev",
        "www.gov.uk",
        "www.w3.org",
    },
    "docs/product/delivery-architecture.md": {
        "c4model.com",
        "cbr.ru",
        "developer.tbank.ru",
        "docshub.moex.com",
        "www.cbr.ru",
    },
}
local_test_hosts = {"localhost", "127.0.0.1", "api", "attacker.invalid"}
image_registries = {"docker.io", "ghcr.io"}

# The generated plan quotes the same references as the Markdown sources.
reference_hosts_by_file["artifacts/delivery-plan/index.html"] = set().union(
    *reference_hosts_by_file.values()
)
# Swagger UI 5.36.0 includes examples and license notices in its bundled assets.
reference_hosts_by_file["artifacts/delivery-plan/swagger.html"] = {
    "base",
    "datatracker.ietf.org",
    "example.com",
    "fb.me",
    "feross.org",
    "instagram.com",
    "jedwatson.github.io",
    "json-schema.org",
    "reactjs.org",
    "redux.js.org",
    "soundcloud.com",
    "spdx.org",
    "spec.openapis.org",
    "swagger.io",
    "tailwindcss.com",
    "twitter.com",
    "validator.swagger.io",
    "vladimirgorej.com",
    "www.apache.org",
    "www.facebook.com",
    "www.rfc-editor.org",
    "www.tiktok.com",
    "www.w3.org",
}


def forbidden(path):
    name = re.sub(r"\.(?:gz|bz2|xz|zst|zip)$", "", path.name.lower())
    return (
        (name.startswith(".env") and name != ".env.example")
        or name.endswith((".key", ".pem", ".p12", ".pfx", ".dump", ".backup", ".sqlite3", ".sql"))
        or name in {"id_rsa", "id_ed25519", "id_ecdsa", ".pgpass"}
        or (path.parts[0] == "artifacts" and str(path) not in reference_hosts_by_file)
    )


def index_files():
    # Blob IDs work even when a staged file has since changed or disappeared.
    records = subprocess.check_output(["git", "ls-files", "-s", "-z"], cwd=root)
    entries = []
    for record in records.split(b"\0"):
        if not record:
            continue
        metadata, name = record.split(b"\t", 1)
        mode, oid, stage = metadata.split()
        if stage != b"0" or mode == b"160000":
            raise SystemExit("Cannot scan unresolved entry or submodule: " + os.fsdecode(name))
        entries.append((Path(os.fsdecode(name)), oid))
    data = subprocess.check_output(
        ["git", "cat-file", "--batch"], cwd=root, input=b"".join(oid + b"\n" for _, oid in entries)
    )
    offset = 0
    for path, oid in entries:
        end = data.index(b"\n", offset)
        actual, kind, size = data[offset:end].split()
        if actual != oid or kind != b"blob":
            raise SystemExit(f"Cannot read indexed file: {path}")
        offset = end + 1
        yield path, data[offset : offset + int(size)]
        offset += int(size) + 1


def working_files():
    if (root / ".git").exists():
        names = subprocess.check_output(
            ["git", "ls-files", "-z", "--cached", "--others", "--exclude-standard"], cwd=root
        )
        for name in names.split(b"\0"):
            if name:
                path = root / os.fsdecode(name)
                if path.is_file() and not path.is_symlink():
                    yield path.relative_to(root), path.read_bytes()
        return
    # Keep local checks usable in a source archive without the Git index.
    for directory, folders, names in os.walk(root):
        folders[:] = [name for name in folders if name not in skip]
        for name in names:
            path = Path(directory) / name
            if (name.startswith(".env") and name != ".env.example") or path.is_symlink():
                continue
            yield path.relative_to(root), path.read_bytes()
    for path in (root / "artifacts/delivery-plan").glob("*.html"):
        if not path.is_symlink():
            yield path.relative_to(root), path.read_bytes()


def check(files):
    findings = set()
    for path, data in files:
        if forbidden(path) or re.search(rb"-----BEGIN (?:[A-Z0-9 ]+ )?PRIVATE KEY-----", data):
            findings.add(str(path))
        if path.suffix in {".png", ".zip", ".pyc", ".tsbuildinfo"} or path.name == ".coverage":
            continue
        text = data.decode(errors="replace")
        hosts = {
            host.lower() for host in re.findall(r"https?://([A-Za-z0-9.-]+)", text, re.IGNORECASE)
        }
        if path.name == ".env.example" and re.search(
            r"(?im)^\s*[A-Z0-9_]*(?:PASSWORD|TOKEN|SECRET|KEY)\s*=[^\S\n]*\S", text
        ):
            findings.add(str(path))
        reference_hosts = reference_hosts_by_file.get(path.as_posix(), set())
        if hosts - public_hosts - local_test_hosts - reference_hosts:
            findings.add(str(path))
        for image in re.findall(r"(?:FROM|--from=|image:)\s*([^\s]+)", text):
            registry = image.split("/")[0]
            if "/" in image and "." in registry and registry not in image_registries:
                findings.add(str(path))
    if findings:
        raise SystemExit(
            "Forbidden file, unreviewed host/registry or key material: "
            + ", ".join(sorted(findings))
        )


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--index", action="store_true", help="Read the Git index instead of local files"
    )
    args = parser.parse_args()
    check(index_files() if args.index else working_files())
    print("Portability scan passed (" + ("index" if args.index else "working tree") + ")")
