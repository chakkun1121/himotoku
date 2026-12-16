"""Headless smoke tests: python3 tests/desktop_cli.py path/to/himotoku (Pillow)."""
import io
import json
import os
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

from PIL import Image, ImageChops

exe = Path(sys.argv[1]).resolve()
env = dict(os.environ, NO_PROXY="127.0.0.1", no_proxy="127.0.0.1")
for key in ["DISPLAY", "WAYLAND_DISPLAY", "MIR_SOCKET"]:
    env.pop(key, None)


def run(*args, success=True):
    result = subprocess.run([exe, *args], env=env, capture_output=True, timeout=20)
    assert (result.returncode == 0) == success, (args, result.stderr)
    return result.stdout


calls = []


class IIIF(BaseHTTPRequestHandler):
    def do_GET(self):
        calls.append((self.path, self.headers["User-Agent"]))
        if self.path == "/manifest":
            data = {"items": [{"items": [{"items": [{"body": {
                "service": [{"id": "/" + name}]}}]}]} for name in ("right", "left")]}
        elif self.path == "/v2":
            data = {"sequences": [{"canvases": [{"images": [{"resource": {
                "service": {"@id": "/left"}}}]}]}]}
        elif self.path.endswith("/info.json"):
            data = {"width": 5, "height": 2, "tiles": [{"width": 3, "scaleFactors": [1]}]}
            if self.path.startswith("/right"):
                data.update(type="ImageService3", height=3)
        else:
            _, side, region, size, _, _ = self.path.split("/")
            x, y, w, h = map(int, region.split(","))
            assert size == (f"{w},{h}" if side == "right" else f"{w},")
            buf = io.BytesIO()
            Image.new("RGB", (w, h), (x, y, 255 if side == "right" else 0)).save(buf, "PNG")
            data = buf.getvalue()
        self.send_response(200)
        self.end_headers()
        self.wfile.write(data if isinstance(data, bytes) else json.dumps(data).encode())


with tempfile.TemporaryDirectory() as folder, HTTPServer(("127.0.0.1", 0), IIIF) as server:
    threading.Thread(target=server.serve_forever, daemon=True).start()
    root = Path(folder)
    run("--help")
    run("-d", success=False)
    run("--invalid-option", success=False)
    run("--concat", root / "empty.png", root / "*.jpg", success=False)
    assert not list(root.iterdir())
    Image.new("RGB", (6, 4), "red").save(root / "絵 2.png")
    Image.new("RGB", (2, 2), "blue").save(root / "絵 10.png")
    out = root / "out.png"
    run("--concat", out, root / "絵 *.png")
    with Image.open(out) as img:
        assert img.size == (10, 4)
        assert img.getpixel((3, 0)) == (0, 0, 255, 255)
        assert img.getpixel((4, 0)) == (255, 0, 0, 255)
    original = out.read_bytes()
    run("--join", out, root / "絵 *.png", success=False)
    assert out.read_bytes() == original
    pattern = Image.frombytes("L", (360, 400), bytes(
        (x*43 + y*17 + x*y*29) % 251 for y in range(400) for x in range(360)))
    pattern.crop((160, 0, 360, 400)).save(root / "1.png")
    pattern.crop((0, 0, 200, 400)).save(root / "2.png")
    run("--join", root / "join.png", root / "2.png", root / "1.png")
    with Image.open(root / "join.png") as img:
        assert img.size == pattern.size
        assert not ImageChops.difference(pattern, img.convert("L")).getbbox()
    base = f"http://127.0.0.1:{server.server_port}"
    run("-d", root / "iiif", base + "/manifest")
    with Image.open(root / "iiif.png") as img:
        assert img.size == (10, 3)
        assert img.getpixel((0, 2))[3] == 0
        assert img.getpixel((4, 0)) == (3, 0, 0, 255)
        assert img.getpixel((9, 2)) == (3, 0, 255, 255)
    run(base + "/v2", "-d", root / "v2.png")
    run("-d", root / "info.png", base + "/left/info.json")
    assert (root / "v2.png").read_bytes() == (root / "info.png").read_bytes()
    assert all("himotoku/" in ua for path, ua in calls)
    server.shutdown()
print("PASS: desktop CLI")
