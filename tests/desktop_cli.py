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
    run("--concat", root / "pair.png", root / "1.png", root / "2.png", "--auto-pair", "1")
    assert (root / "pair.png").read_bytes() == (root / "join.png").read_bytes()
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
    # Edits and reports run without a display server, including combined input.
    source = root / "巻頭.png"
    sheet = Image.new("RGB", (600, 300), (165, 166, 161))
    sheet.paste((202, 182, 132), (90, 38, 550, 260))
    sheet.paste((75, 55, 23), (0, 150, 90, 155))
    for x in range(100, 500, 8):
        sheet.paste("black", (x, 274, x + 1, 290))
    sheet.save(source)
    info = json.loads(run("--info", source))[0]
    assert info["width"] == 600 and info["bytes"] == source.stat().st_size
    mm = json.loads(run("--measure", "0,0,48,64", source))
    assert mm["estimated"] and mm["cm"] == 1, mm
    assert json.loads(run("--measure", "0,0,48,64", source, "--px-per-cm", "40"))["cm"] == 2
    assert json.loads(run("--measure", "0,0,48,64", source, "--calibrate", "20,0,60,0"))["cm"] == 2
    rect = json.loads(run("--detect-trim", source))
    assert 80 <= rect["x"] <= 90 and 550 <= rect["x"] + rect["w"] <= 560
    run("--auto-trim", root / "trim.png", source)
    with Image.open(root / "trim.png") as image:
        assert image.size == (rect["w"], rect["h"])
    run("--concat", root / "both.png", source, root / "trim.png", "--auto-trim")
    sheet.save(root / "絵 30.png")
    run("--concat", root / "exclude.png", root / "絵 *.png", "--exclude", "3", "--seam", "1,1,-1")
    with Image.open(root / "exclude.png") as image:
        assert image.size == (9, 5), image.size
    for ext in ("jpeg", "tiff", "webp", "png"):
        target = root / ("cut." + ext)
        quality = ["--quality", "93"] if ext in ("jpeg", "webp") else []
        run("--edit", target, source, "--level", "0,1,420,0", "--crop", "120,80,200,120",
            "--ratio", "4:3", *quality)
        with Image.open(target) as image:
            assert image.size == (160,120)
            assert image.format == ext.upper()
    run("-d", root / "detail.png", base + "/manifest", "--crop", "0,0,2,2")
    with Image.open(root / "detail.png") as image:
        assert image.size == (2,2)
    pdf = root / "print.pdf"
    run("--edit", pdf, source, "--paper", "A4P", "--rows", "2", "--height-mm", "220", "--overlap-mm", "5")
    assert pdf.read_bytes().startswith(b"%PDF-1.4") and b"/Count 3 " in pdf.read_bytes()
    for memo in ["dots", "blank"]:
        target = root / (memo+".pdf")
        run("--edit", target, source, "--worksheet", memo, "--paper", "B5",
            "--color", "mono", "--opacity", "70", "--contrast", "120")
        data = target.read_bytes()
        assert b"/Count 1 " in data and (b"0.706 G" in data) == (memo=="dots")
        assert b"283.46457 0 116.22047 cm" in data  # 100 mm tall, 41 mm above lower edge
    run("--edit",root/"custom.pdf",source,"--worksheet","blank","--paper","250x180","--color","color")
    run("--edit",root/"portrait.pdf",source,"--worksheet","dots","--paper","A4P","--height-mm","80")
    assert b"226.77165 0 307.55906 cm" in (root/"portrait.pdf").read_bytes()
    grid = root/"grid.pdf"
    run("--print-grid",grid,"--paper","A4P")
    grid_data = grid.read_bytes()
    assert grid_data.count(b" l S")==130  # 50 grid lines and 4 x 20 ticks
    assert grid_data.count(b"(20) Tj")==4
    assert b"283.46457 283.46457 re S" in grid_data
    assert b"592.44094 839.05512 re S" in grid_data
    assert b"841.88976 l S" in grid_data and b"595.27559 " in grid_data
    run("--print-grid",root/"tiny.pdf","--paper","90x120",success=False)
    run("--edit",root/"corrected.pdf",source,"--worksheet","blank","--measured-mm","98")
    assert b"289.24956 0 " in (root/"corrected.pdf").read_bytes()
    for option in [("--worksheet","invalid"),("--worksheet","dots","--rows","2"),
                   ("--worksheet","dots","--paper","210x90"),("--opacity","50")]:
        run("--edit",root/"bad.pdf",source,*option,success=False)
    for args in [("--quality","90"),("--rotate","NaN"),("--crop","600,0,10,10"),("--ratio","3:0")]:
        run("--edit", root / "bad.png", source,*args,success=False)
        assert not (root / "bad.png").exists()
    # The format markers distinguish the reversible transform from an
    # irreversible encode even if a nearly uniform input looks identical.
    rgba = Image.frombytes("RGBA", (97, 263), bytes((i*i + i//37) % 256 for i in range(97*263*4)))
    original = root / "pattern.png"
    rgba.save(original)
    for ext, fmt in (("btf","TIFF"),("tf8","TIFF"),("bigtiff","TIFF"),("bmp","BMP"),
                     ("jpe","JPEG"),("jfif","JPEG"),("jpg2","JPEG2000")):
        target=root/f"archive.{ext}"
        run("--edit",target,original)
        if fmt=="TIFF":
            assert target.read_bytes()[:4] in (b"II+\0",b"MM\0+")
        with Image.open(target) as im:
            assert im.format==fmt and im.size==rgba.size
            if fmt!="JPEG": assert im.convert("RGBA").tobytes()==rgba.tobytes()
        result=root/f"from-{ext}.png"
        run("--edit",result,target)
        with Image.open(result) as im:
            assert im.size==rgba.size
            if fmt!="JPEG": assert im.convert("RGBA").tobytes()==rgba.tobytes()
    for mode, flags in (("default",[]),("lossless",["--lossless"]),("lossy",["--lossy","--quality","55"])):
        target = root / f"{mode}.JXL"
        result = root / f"jxl-{mode}.png"
        run("--edit",target,original,*flags)
        assert json.loads(run("--info",target))[0]["format"] == "JPEG XL"
        run("--edit",result,target)
        with Image.open(result) as im:
            assert im.size == rgba.size
            assert (im.convert("RGBA").tobytes()==rgba.tobytes()) == (mode!="lossy")
    run("--edit",root/"bad.jxl",original,"--quality","55",success=False)
    external_jxl = Path(__file__).parent / "fixtures/green.jxl"
    assert json.loads(run("--info",external_jxl))[0]["width"] == 64
    (root/"second.jxl").write_bytes(external_jxl.read_bytes())
    run("--concat",root/"pair.jxl",external_jxl,root/"second.jxl")
    assert json.loads(run("--info",root/"pair.jxl"))[0]["width"] == 128
    for ext in ("jp2", "j2k"):
        for lossless in (True, False):
            target = root / f"{ext}-{lossless}.{ext}"
            flags = ["--lossless"] if lossless else ["--lossy","--quality","55"]
            run("--edit", target, original, *flags)
            data = target.read_bytes()
            assert data.startswith(b"\xffO") == (ext == "j2k")
            assert data[data.index(b"\xffR")+13] == int(lossless)
            with Image.open(target) as result:
                assert result.size == rgba.size
                assert (result.convert("RGBA").tobytes() == rgba.tobytes()) == lossless
            converted = root / f"{ext}-{lossless}.png"
            run("--edit", converted, target)
            with Image.open(converted) as result:
                assert (result.tobytes() == rgba.tobytes()) == lossless
            assert json.loads(run("--info",target))[0]["format"] == "JPEG 2000"
    external = root / "external.jp2"
    pattern.save(external,format="JPEG2000",tile_size=(90,100))
    run("--edit", root / "external.png", external)
    with Image.open(root / "external.png") as result:
        assert result.convert("L").tobytes() == pattern.tobytes()
    run("--concat",root/"pair.jp2",external,root/"external.png")
    with Image.open(root/"pair.jp2") as result:
        assert result.size == (720,400)
    run("--edit",root/"bad.jp2",external,"--lossless","--quality","30",success=False)
    run("--edit",root/"bad.jp2",external,"--lossy","--lossless",success=False)
    bad=root/"broken.jp2"
    bad.write_bytes(external.read_bytes()[:30])
    run("--edit",root/"bad.png",bad,success=False)
    assert not (root/"bad.png").exists()
    server.shutdown()
print("PASS: desktop CLI")
