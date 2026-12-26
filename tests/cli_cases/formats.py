import json
from pathlib import Path

from PIL import Image


def check_formats(run, root, pattern):
    # The format markers distinguish the reversible transform from an
    # irreversible encode even if a nearly uniform input looks identical.
    rgba = Image.frombytes("RGBA", (97, 263), bytes((i * i + i // 37) % 256 for i in range(97 * 263 * 4)))
    original = root / "pattern.png"
    rgba.save(original)
    check_aliases(run, root, original, rgba)
    check_jxl(run, root, original, rgba)
    check_jpeg2000(run, root, original, rgba, pattern)


def check_aliases(run, root, original, rgba):
    for ext, fmt in (
        ("btf", "TIFF"),
        ("tf8", "TIFF"),
        ("bigtiff", "TIFF"),
        ("bmp", "BMP"),
        ("jpe", "JPEG"),
        ("jfif", "JPEG"),
        ("jpg2", "JPEG2000"),
    ):
        target = root / f"archive.{ext}"
        run("--edit", target, original)
        if fmt == "TIFF":
            assert target.read_bytes()[:4] in (b"II+\0", b"MM\0+")
        with Image.open(target) as im:
            assert im.format == fmt and im.size == rgba.size
            if fmt != "JPEG":
                assert im.convert("RGBA").tobytes() == rgba.tobytes()
        result = root / f"from-{ext}.png"
        run("--edit", result, target)
        with Image.open(result) as im:
            assert im.size == rgba.size
            if fmt != "JPEG":
                assert im.convert("RGBA").tobytes() == rgba.tobytes()


def check_jxl(run, root, original, rgba):
    for mode, flags in (("default", []), ("lossless", ["--lossless"]), ("lossy", ["--lossy", "--quality", "55"])):
        target = root / f"{mode}.JXL"
        result = root / f"jxl-{mode}.png"
        run("--edit", target, original, *flags)
        assert json.loads(run("--info", target))[0]["format"] == "JPEG XL"
        run("--edit", result, target)
        with Image.open(result) as im:
            assert im.size == rgba.size
            assert (im.convert("RGBA").tobytes() == rgba.tobytes()) == (mode != "lossy")
    run("--edit", root / "bad.jxl", original, "--quality", "55", success=False)
    external_jxl = Path(__file__).parents[1] / "fixtures/green.jxl"
    assert json.loads(run("--info", external_jxl))[0]["width"] == 64
    (root / "second.jxl").write_bytes(external_jxl.read_bytes())
    run("--concat", root / "pair.jxl", external_jxl, root / "second.jxl")
    assert json.loads(run("--info", root / "pair.jxl"))[0]["width"] == 128


def check_jpeg2000(run, root, original, rgba, pattern):
    for ext in ("jp2", "j2k"):
        for lossless in (True, False):
            target = root / f"{ext}-{lossless}.{ext}"
            flags = ["--lossless"] if lossless else ["--lossy", "--quality", "55"]
            run("--edit", target, original, *flags)
            data = target.read_bytes()
            assert data.startswith(b"\xffO") == (ext == "j2k")
            assert data[data.index(b"\xffR") + 13] == int(lossless)
            with Image.open(target) as result:
                assert result.size == rgba.size
                assert (result.convert("RGBA").tobytes() == rgba.tobytes()) == lossless
            converted = root / f"{ext}-{lossless}.png"
            run("--edit", converted, target)
            with Image.open(converted) as result:
                assert (result.tobytes() == rgba.tobytes()) == lossless
            assert json.loads(run("--info", target))[0]["format"] == "JPEG 2000"
    external = root / "external.jp2"
    pattern.save(external, format="JPEG2000", tile_size=(90, 100))
    run("--edit", root / "external.png", external)
    with Image.open(root / "external.png") as result:
        assert result.convert("L").tobytes() == pattern.tobytes()
    run("--concat", root / "pair.jp2", external, root / "external.png")
    with Image.open(root / "pair.jp2") as result:
        assert result.size == (720, 400)
    run("--edit", root / "bad.jp2", external, "--lossless", "--quality", "30", success=False)
    run("--edit", root / "bad.jp2", external, "--lossy", "--lossless", success=False)
    bad = root / "broken.jp2"
    bad.write_bytes(external.read_bytes()[:30])
    run("--edit", root / "bad.png", bad, success=False)
    assert not (root / "bad.png").exists()
