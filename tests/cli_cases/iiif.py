import io
import json
from http.server import BaseHTTPRequestHandler

from PIL import Image


class IIIF(BaseHTTPRequestHandler):
    def do_GET(self):
        self.server.calls.append((self.path, self.headers["User-Agent"]))
        if self.path == "/manifest":
            data = {
                "items": [
                    {"items": [{"items": [{"body": {"service": [{"id": "/" + name}]}}]}]}
                    for name in ("right", "left")
                ]
            }
        elif self.path == "/v2":
            data = {"sequences": [{"canvases": [{"images": [{"resource": {"service": {"@id": "/left"}}}]}]}]}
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


def check_downloads(run, root, server):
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
    assert all("himotoku/" in ua for path, ua in server.calls)
    return base
