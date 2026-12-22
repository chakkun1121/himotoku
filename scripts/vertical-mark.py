"""Extract Kouzan's own vertical punctuation and prolonged sound mark for WebKitGTK (fontTools)."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont

fonts = Path(__file__).resolve().parents[1] / "assets/fonts"
font = TTFont(fonts / "衡山毛筆フォント.ttf", recalcTimestamp=False)
codes = list(map(ord, "。、ー〈〉《》「」『』【】〔〕（）［］｛｝"))
gsub = font["GSUB"].table
for code in codes:
    base = font.getBestCmap()[code]
    vertical = next(sub.mapping[base]
                    for feature in gsub.FeatureList.FeatureRecord if feature.FeatureTag == "vert"
                    for i in feature.Feature.LookupListIndex
                    for sub in gsub.LookupList.Lookup[i].SubTable if base in sub.mapping)
    for table in font["cmap"].tables:
        if table.isUnicode():
            table.cmap[code] = vertical
# The source has trailing bytes in its optional screen hinting table.
del font["gasp"]
del font["mort"]
only = subset.Subsetter()
only.populate(unicodes=codes)
only.subset(font)
for record in font["name"].names:
    if record.nameID in (1, 3, 4, 6):
        record.string = "HimotokuVerticalMark".encode(record.getEncoding())
font.flavor = "woff"
font.save(fonts / "vertical-mark.woff")
