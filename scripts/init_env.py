"""Generate a private Compose environment for one checkout."""

import hashlib
import os
import secrets
import socket
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ENV_FILE = ROOT / ".env.stand"


def project_name():
    return "pension-" + hashlib.sha256(os.fsencode(ROOT)).hexdigest()[:16]


def choose_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def origins(port):
    return f"http://127.0.0.1:{port},http://localhost:{port}"


def main():
    if ENV_FILE.exists():
        raise SystemExit(".env.stand уже существует. Файл сохранён без изменений.")
    if (ROOT / ".env").exists() and os.environ.get("NEW_STAND") != "1":
        raise SystemExit(
            "Найден .env прежнего стенда. Для отдельной пустой базы выполните "
            "make init-env NEW_STAND=1. См. docs/development.md."
        )
    port = choose_port()
    values = {
        "PENSION_PROJECT": project_name(),
        "DJANGO_SECRET_KEY": secrets.token_urlsafe(64),
        "POSTGRES_PASSWORD": secrets.token_urlsafe(32),
        "WEB_PORT": str(port),
        "CSRF_TRUSTED_ORIGINS": origins(port),
    }
    template = (ROOT / ".env.example").read_text()
    for key, value in values.items():
        template = template.replace(f"\n{key}=\n", f"\n{key}={value}\n")
    fd = os.open(ENV_FILE, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as stream:
        stream.write(template)
    print(f"Создан .env.stand для {project_name()} на http://127.0.0.1:{port}")


if __name__ == "__main__":
    main()
