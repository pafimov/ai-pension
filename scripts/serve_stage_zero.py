"""Serve only the public Stage 0 prototype files on loopback."""

import argparse
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from shutil import copyfile
from tempfile import TemporaryDirectory

PROTOTYPE = Path("docs/product/stage-0/prototype")
PUBLIC_FILES = (
    PROTOTYPE / "index.html",
    PROTOTYPE / "prototype.css",
    PROTOTYPE / "prototype.js",
    Path("frontend/src/assets/morning-at-fifty.webp"),
)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=18701)
    args = parser.parse_args()
    repository = Path(__file__).resolve().parents[1]

    with TemporaryDirectory(prefix="pension-stage-zero-") as directory:
        for relative in PUBLIC_FILES:
            destination = Path(directory) / relative
            destination.parent.mkdir(parents=True, exist_ok=True)
            copyfile(repository / relative, destination)

        handler = partial(SimpleHTTPRequestHandler, directory=directory)
        with ThreadingHTTPServer(("127.0.0.1", args.port), handler) as server:
            url = f"http://127.0.0.1:{server.server_port}/{PROTOTYPE.as_posix()}/"
            print(url, flush=True)
            try:
                server.serve_forever()
            except KeyboardInterrupt:
                pass


if __name__ == "__main__":
    main()
