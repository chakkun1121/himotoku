"""Headless smoke tests: python3 tests/desktop_cli.py path/to/himotoku (Pillow)."""

import os
import subprocess
import sys
import tempfile
import threading
from http.server import HTTPServer
from pathlib import Path

from cli_cases.editing import check_edits, check_invalid_edits, check_joining
from cli_cases.formats import check_formats
from cli_cases.iiif import IIIF, check_downloads
from cli_cases.printing import check_printing


def main(exe):
    env = dict(os.environ, NO_PROXY="127.0.0.1", no_proxy="127.0.0.1")
    for key in ["DISPLAY", "WAYLAND_DISPLAY", "MIR_SOCKET"]:
        env.pop(key, None)

    def run(*args, success=True):
        result = subprocess.run([exe, *args], check=False, env=env, capture_output=True, timeout=20)
        assert (result.returncode == 0) == success, (args, result.stderr)
        return result.stdout

    with tempfile.TemporaryDirectory() as folder, HTTPServer(("127.0.0.1", 0), IIIF) as server:
        server.calls = []
        threading.Thread(target=server.serve_forever, daemon=True).start()
        root = Path(folder)
        try:
            pattern = check_joining(run, root)
            base = check_downloads(run, root, server)
            source = check_edits(run, root, base)
            check_printing(run, root, source)
            check_invalid_edits(run, root, source)
            check_formats(run, root, pattern)
        finally:
            server.shutdown()
    print("PASS: desktop CLI")


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
