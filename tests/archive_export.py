"""Run with python3 tests/archive_export.py path/to/himotoku [RGB.icc]."""
import io
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile

from PIL import Image, ImageCms

exe = Path(sys.argv[1]).resolve()
profile = ImageCms.getOpenProfile(sys.argv[2]) if len(sys.argv)>2 else ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
srgb = ImageCms.createProfile("sRGB")
tool = shutil.which("exiftool")
with tempfile.TemporaryDirectory() as folder:
    root = Path(folder)
    files = [root/"a.jpg", root/"b.jpg"]
    for i, path in enumerate(files):
        exif = Image.Exif()
        exif[315] = "Museum"
        exif[272] = f"camera{i}"
        exif[305] = "Previous software"
        exif[274] = 1
        Image.new("RGB", (40, 32), (180,90,80)).save(path,exif=exif,icc_profile=profile.tobytes())
        if tool:
            subprocess.run([tool,"-overwrite_original","-XMP-dc:Title=作品名","-IPTC:Keywords=Archive",path],check=True)
    with Image.open(files[0]) as src:
        expected = ImageCms.profileToProfile(src,profile,srgb).getpixel((0,0))
    originals = [f.read_bytes() for f in files]
    for native in ([True,False] if tool else [True]):
        env = {**os.environ,"PATH":""} if native else os.environ
        for ext in ("png","jpg","webp","tiff"):
            out = root/f"crop-{native}.{ext}"
            subprocess.run([exe,"--edit",out,*files[:1],"--crop","2,3,20,18"],env=env,check=True)
            with Image.open(out) as img:
                img.load()
                assert img.size==(20,18)
                assert img.getexif()[315]=="Museum"
                assert img.getexif()[272]=="camera0"
                assert img.getexif()[274]==1
                assert "sRGB" in ImageCms.getProfileDescription(ImageCms.getOpenProfile(io.BytesIO(img.info["icc_profile"])))
                actual=img.getpixel((3,3))[:3]
                assert max(abs(x-y) for x,y in zip(expected,actual)) <= (5 if ext in ("jpg","webp") else 2),(expected,actual)
        out=root/f"combined-{native}.png"
        subprocess.run([exe,"--concat",out,*files],env=env,check=True)
        with Image.open(out) as img:
            img.load()
            assert img.size==(80,32)
            assert img.getexif()[315]=="Museum"
            assert 272 not in img.getexif()
        if not native:
            tags=json.loads(subprocess.check_output([tool,"-j","-Software","-Title","-Keywords",out]))[0]
            assert tags["Software"]=="ひもとく" and tags["Title"]=="作品名" and tags["Keywords"]=="Archive",tags
        sidecar=Path(str(out)+".json")
        data=json.loads(sidecar.read_text(encoding="utf8"))
        assert [s["file"] for s in data["sources"]]==["a.jpg","b.jpg"]
        for i,s in enumerate(data["sources"]):
            assert f"camera{i}" in str(s["metadata"])
        out.unlink()
        saved=sidecar.read_bytes()
        assert subprocess.run([exe,"--concat",out,*files],env=env).returncode!=0
        assert not out.exists() and saved==sidecar.read_bytes()
    assert originals==[f.read_bytes() for f in files]
print("OK  ICC conversion, EXIF, common metadata, per-source JSON, collision protection")
