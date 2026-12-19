"""Run Compose and browser tests against the current checkout."""

import argparse
import hashlib
import json
import os
import secrets
import subprocess
import sys

from init_env import ENV_FILE, ROOT, origins, project_name


def source_id():
    digest = hashlib.sha256()
    for name in (
        "backend/config",
        "backend/pension",
        "backend/manage.py",
        "backend/pyproject.toml",
        "backend/uv.lock",
        "backend/Dockerfile",
        "backend/.dockerignore",
        "frontend/src",
        "frontend/public",
        "frontend/index.html",
        "frontend/package*.json",
        "frontend/*.config.ts",
        "frontend/tsconfig.json",
        "frontend/Dockerfile",
        "frontend/.npmrc",
        "infra",
        "compose.yaml",
        ".dockerignore",
    ):
        for source in sorted(ROOT.glob(name)):
            for path in sorted(source.rglob("*")) if source.is_dir() else [source]:
                if path.is_file() and "__pycache__" not in path.parts:
                    digest.update(os.fsencode(path.relative_to(ROOT)) + b"\0")
                    digest.update(hashlib.sha256(path.read_bytes()).digest())
    return digest.hexdigest()


class Stand:
    def __init__(self):
        if not ENV_FILE.is_file() or ENV_FILE.is_symlink():
            raise SystemExit("Нет локального .env.stand. Выполните make init-env.")
        config = dict(
            line.split("=", 1)
            for line in ENV_FILE.read_text().splitlines()
            if line and not line.startswith("#")
        )
        if config.get("PENSION_PROJECT") != project_name():
            raise SystemExit(".env.stand принадлежит другой копии. См. docs/development.md.")
        port = int(config["WEB_PORT"])
        if not 1024 <= port <= 65535 or config.get("CSRF_TRUSTED_ORIGINS") != origins(port):
            raise SystemExit("Проверьте WEB_PORT и CSRF_TRUSTED_ORIGINS в .env.stand.")
        if config.get("APP_ENV") != "local" or config.get("POSTGRES_HOST") != "db":
            raise SystemExit("Команды стенда требуют локальную БД Compose.")
        self.binding = f"127.0.0.1:{port}"
        self.url = "http://" + self.binding
        self.source = source_id()
        self.env = {
            key: value
            for key, value in os.environ.items()
            if key not in config and not key.startswith(("COMPOSE_", "PENSION_", "POSTGRES_"))
        }
        self.env.update(PENSION_SOURCE=self.source, PENSION_ENV_FILE=ENV_FILE.name)
        self.command = [
            "docker",
            "compose",
            "-p",
            project_name(),
            "--env-file",
            ENV_FILE.name,
            "-f",
            "compose.yaml",
        ]
        if self.env.get("BUILD_CA_FILE"):
            self.command.extend(["-f", "compose.build-ca.yaml"])

    def compose(self, *args, **kwargs):
        return subprocess.run(
            [*self.command, *args], cwd=ROOT, env=self.env, text=True, check=True, **kwargs
        )

    def output(self, *args):
        return self.compose(*args, stdout=subprocess.PIPE).stdout.strip()

    def verify(self):
        if self.output("port", "web", "8080") != self.binding:
            raise SystemExit("Порт Compose не совпадает с .env.stand. Проверьте make up.")
        for service in ("web", "api"):
            container = self.output("ps", "-q", service)
            marker = subprocess.check_output(
                [
                    "docker",
                    "inspect",
                    "-f",
                    '{{ index .Config.Labels "pension.source" }}',
                    container,
                ],
                text=True,
                env=self.env,
            ).strip()
            if marker != self.source:
                raise SystemExit(f"Сборка {service} устарела. Сначала выполните make up.")
        print(f"{project_name()} {self.url}", flush=True)

    def manage(self, *args, **kwargs):
        self.compose("exec", "-T", "api", "python", "manage.py", *args, **kwargs)

    def accounts(self, users, *, create):
        self.manage(
            "shell",
            "-c",
            """
import json, sys
from django.contrib.auth import get_user_model
from django.db import transaction
create, users = json.load(sys.stdin)
with transaction.atomic():
    for username, password, staff in users:
        manager = get_user_model().objects
        if create:
            manager.create_user(username=username, password=password, is_staff=staff)
        else:
            user = manager.get(username=username, is_staff=staff, is_superuser=False)
            if user.check_password(password):
                user.delete()
""",
            input=json.dumps([create, users]),
        )

    def e2e(self, guest):
        for key in ("E2E_BASE_URL", "DEMO_APP_URL"):
            if os.environ.get(key, self.url).rstrip("/") != self.url:
                raise SystemExit(f"{key} указывает на другой стенд. Проверьте make url.")
        self.verify()
        env = dict(os.environ, E2E_BASE_URL=self.url, DEMO_APP_URL=self.url)
        command = ["npm", "run", "test:e2e"]
        if guest:
            command.extend(["--", "e2e/onboarding.spec.ts"])
            subprocess.run(command, cwd=ROOT / "frontend", env=env, check=True)
            return
        users = []
        for prefix in ("E2E_", "E2E_STAFF_"):
            name, password = "e2e-" + secrets.token_hex(12), secrets.token_urlsafe(32)
            users.append((name, password, prefix == "E2E_STAFF_"))
            env[prefix + "USERNAME"] = name
            env[prefix + "PASSWORD"] = password
            if os.environ.get("GITHUB_ACTIONS") == "true":
                print(f"::add-mask::{password}", flush=True)
        self.accounts(users, create=True)
        try:
            subprocess.run(command, cwd=ROOT / "frontend", env=env, check=True)
            self.manage("check_release", "--require-plan", "--plan-owner", users[0][0])
        finally:
            self.accounts(users, create=False)


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("action", choices=["up", "down", "user", "logs", "url", "e2e", "e2e-guest"])
    action = parser.parse_args().action
    stand = Stand()
    if action == "up":
        stand.compose("up", "--build", "--wait")
        stand.manage("check_release")
        stand.verify()
    elif action == "url":
        print(stand.url)
    elif action == "down":
        stand.compose("down")
    elif action == "logs":
        stand.compose("logs", "--tail=100", "-f")
    elif action == "user":
        stand.compose("exec", "api", "python", "manage.py", "createsuperuser")
    else:
        stand.e2e(guest=action == "e2e-guest")


if __name__ == "__main__":
    try:
        main()
    except subprocess.CalledProcessError as error:
        sys.exit(error.returncode)
