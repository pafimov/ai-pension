"""Regression tests in throwaway checkouts, without a running Docker daemon."""

import os
import shutil
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import stand

ROOT = Path(__file__).resolve().parents[1]


class CheckoutTests(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        self.root = Path(tmp.name)
        (self.root / "scripts").mkdir()
        for name in ("init_env", "stand", "check_portability", "check_migrations"):
            shutil.copy(ROOT / "scripts" / (name + ".py"), self.root / "scripts")
        shutil.copy(ROOT / ".env.example", self.root)
        self.env = {
            k: v for k, v in os.environ.items() if not k.startswith("GIT_") and k != "NEW_STAND"
        }
        self.cmd("git", "init", "-q")

    def cmd(self, *args, ok=True):
        result = subprocess.run(
            args, cwd=self.root, env=self.env, text=True, capture_output=True, check=False
        )
        self.assertEqual(result.returncode == 0, ok, result.stderr)
        return result.stdout.strip()

    def test_index_and_local_content_are_independent(self):
        path = self.root / "example.txt"
        marker = "-----BEGIN " + "PRIVATE KEY-----"
        path.write_text(marker)
        self.cmd("git", "add", "example.txt")
        path.write_text("clean")
        scan = [sys.executable, "scripts/check_portability.py"]
        self.cmd(*scan, "--index", ok=False)
        self.cmd(*scan)
        self.cmd("git", "add", "example.txt")
        path.write_text(marker)
        self.cmd(*scan, "--index")
        self.cmd(*scan, ok=False)

    def test_index_rejects_forbidden_names_even_after_local_removal(self):
        for name in (".env", ".env.stand", "key.pem", "db.dump", "db.sql.gz"):
            with self.subTest(name=name):
                path = self.root / name
                path.touch()
                self.cmd("git", "add", "-f", name)
                path.unlink()
                self.cmd(sys.executable, "scripts/check_portability.py", "--index", ok=False)
                self.cmd("git", "add", "-u", name)

    def test_migrations_can_only_be_added(self):
        directory = self.root / "backend/example/migrations"
        directory.mkdir(parents=True)
        old = directory / "0001.py"
        old.write_text("original")
        self.cmd("git", "add", "backend")
        scan = [sys.executable, "scripts/check_migrations.py", self.cmd("git", "write-tree")]
        (directory / "0002.py").write_text("extra")
        self.cmd("git", "add", "backend")
        self.cmd(*scan)
        old.write_text("modified")
        self.cmd(*scan, ok=False)
        old.write_text("original")
        old.rename(directory / "moved.py")
        self.cmd("git", "add", "-A")
        self.cmd(*scan, ok=False)

    def test_initialization_preserves_legacy_env_and_rejects_foreign_stand(self):
        legacy = self.root / ".env"
        legacy.write_text("unchanged")
        init = [sys.executable, "scripts/init_env.py"]
        self.cmd(*init, ok=False)
        self.env["NEW_STAND"] = "1"
        self.cmd(*init)
        self.assertEqual(legacy.read_text(), "unchanged")
        path = self.root / ".env.stand"
        self.assertEqual(path.stat().st_mode & 0o777, 0o600)
        content = path.read_text()
        self.cmd(*init, ok=False)
        self.assertEqual(path.read_text(), content)
        url = self.cmd(sys.executable, "scripts/stand.py", "url")
        self.assertIn(f"CSRF_TRUSTED_ORIGINS={url},", content)
        second = self.root / "other"
        shutil.copytree(self.root / "scripts", second / "scripts")
        shutil.copy(path, second)
        self.cmd(sys.executable, "other/scripts/stand.py", "url", ok=False)


class BrowserTests(unittest.TestCase):
    def setUp(self):
        config = (
            f"PENSION_PROJECT={stand.project_name()}\nAPP_ENV=local\nPOSTGRES_HOST=db\n"
            f"WEB_PORT=45678\nCSRF_TRUSTED_ORIGINS={stand.origins(45678)}\n"
        )
        with patch("stand.ENV_FILE") as file, patch("stand.source_id", return_value="current"):
            file.is_symlink.return_value = False
            file.read_text.return_value = config
            self.stand = stand.Stand()

    def test_wrong_port_and_old_image_abort_before_provisioning(self):
        with patch.object(self.stand, "output") as output, patch.dict(os.environ, {}, clear=True):
            output.return_value = "127.0.0.1:45679"
            with self.assertRaisesRegex(SystemExit, "Порт"):
                self.stand.e2e(False)
            output.side_effect = [self.stand.binding, "container"]
            with (
                patch("stand.subprocess.check_output", return_value="old"),
                self.assertRaisesRegex(SystemExit, "устарела"),
            ):
                self.stand.e2e(False)
            os.environ["E2E_BASE_URL"] = "http://127.0.0.1:45679"
            with self.assertRaisesRegex(SystemExit, "E2E_BASE_URL"):
                self.stand.e2e(False)

    def test_separate_roles_and_cleanup_after_failed_run(self):
        with (
            patch.dict(os.environ, {}, clear=True),
            patch.object(self.stand, "verify"),
            patch.object(self.stand, "accounts") as accounts,
            patch(
                "stand.subprocess.run", side_effect=subprocess.CalledProcessError(1, "npm")
            ) as run,
        ):
            with self.assertRaises(subprocess.CalledProcessError):
                self.stand.e2e(False)
            users = accounts.call_args_list[0].args[0]
            self.assertEqual([staff for _, _, staff in users], [False, True])
            self.assertNotEqual(users[0][0], users[1][0])
            self.assertNotEqual(users[0][1], users[1][1])
            env = run.call_args.kwargs["env"]
            self.assertEqual(env["E2E_BASE_URL"], self.stand.url)
            self.assertEqual(env["DEMO_APP_URL"], self.stand.url)
            accounts.assert_called_with(users, create=False)
