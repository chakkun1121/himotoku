"""Keep only the characters used in both Windows dialogs."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

root = Path(__file__).resolve().parents[1]
setup = root / "windows-setup"
text = (setup / "setup.rc").read_text(encoding="utf-8")
font = TTFont(root / "assets/fonts/衡山毛筆フォント.ttf", recalcTimestamp=False)
codes = {ord(c) for c in text if not c.isascii()}
missing = codes - font.getBestCmap().keys()
if missing:
    raise ValueError("Missing glyphs: " + "".join(map(chr, missing)))
for table in ("gasp", "mort"):
    del font[table]
only = subset.Subsetter()
only.populate(unicodes=codes | set(range(32, 127)))
only.subset(font)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6):
        record.string = "HimotokuSetup".encode(record.getEncoding())
font.save(setup / "setup.ttf")
