import json

from PIL import Image, ImageChops


def check_joining(run, root):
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
    pattern = Image.frombytes(
        "L", (360, 400), bytes((x * 43 + y * 17 + x * y * 29) % 251 for y in range(400) for x in range(360))
    )
    pattern.crop((160, 0, 360, 400)).save(root / "1.png")
    pattern.crop((0, 0, 200, 400)).save(root / "2.png")
    run("--join", root / "join.png", root / "2.png", root / "1.png")
    with Image.open(root / "join.png") as img:
        assert img.size == pattern.size
        assert not ImageChops.difference(pattern, img.convert("L")).getbbox()
    run("--concat", root / "pair.png", root / "1.png", root / "2.png", "--auto-pair", "1")
    assert (root / "pair.png").read_bytes() == (root / "join.png").read_bytes()
    return pattern


def check_edits(run, root, base):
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
        run(
            "--edit", target, source, "--level", "0,1,420,0", "--crop", "120,80,200,120", "--ratio", "4:3", *quality
        )
        with Image.open(target) as image:
            assert image.size == (160, 120)
            assert image.format == ext.upper()
    run("-d", root / "detail.png", base + "/manifest", "--crop", "0,0,2,2")
    with Image.open(root / "detail.png") as image:
        assert image.size == (2, 2)
    return source


def check_invalid_edits(run, root, source):
    for args in [("--quality", "90"), ("--rotate", "NaN"), ("--crop", "600,0,10,10"), ("--ratio", "3:0")]:
        run("--edit", root / "bad.png", source, *args, success=False)
        assert not (root / "bad.png").exists()
