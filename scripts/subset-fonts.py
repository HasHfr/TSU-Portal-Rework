"""Subsets the two OFL typefaces into src/fonts. Only needed when changing fonts.
Requires fonttools and brotli."""
from pathlib import Path
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.varLib import instancer

ROOT = Path(__file__).resolve().parent.parent
GO = ROOT / "node_modules/@fontsource/firago/files"
SERIF = ROOT / "node_modules/@fontsource-variable/noto-serif-georgian/files"
OUT = ROOT / "src/fonts"

LATIN = list(range(0x20, 0x7F)) + list(range(0xA0, 0x100))
PUNCT = [0x2010, 0x2011, 0x2012, 0x2013, 0x2014, 0x2018, 0x2019, 0x201A, 0x201C, 0x201D,
         0x201E, 0x2022, 0x2026, 0x2032, 0x2212, 0x20BE, 0x20AC, 0x2116]
GEORGIAN = list(range(0x10D0, 0x1100))
CYRILLIC = list(range(0x400, 0x460))


def write(font, name, codes, features):
    opts = subset.Options(flavor="woff2", layout_features=features)
    s = subset.Subsetter(opts)
    s.populate(unicodes=codes)
    s.subset(font)
    font.flavor = "woff2"
    font.save(OUT / name)
    print(name, (OUT / name).stat().st_size)


for weight in (400, 600):
    write(TTFont(GO / f"firago-latin-{weight}-normal.woff2"), f"firago-{weight}.woff2",
          LATIN + PUNCT + GEORGIAN + CYRILLIC, ["kern", "liga", "tnum", "lnum", "mark", "locl"])

for part, codes in (("georgian", GEORGIAN), ("latin", LATIN + PUNCT)):
    f = TTFont(SERIF / f"noto-serif-georgian-{part}-standard-normal.woff2")
    f = instancer.instantiateVariableFont(f, {"wght": 650, "wdth": 80})
    write(f, f"serif-{part}.woff2", codes, ["kern", "liga", "lnum"])
