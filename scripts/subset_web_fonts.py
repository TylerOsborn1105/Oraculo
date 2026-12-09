#!/usr/bin/env python3
"""Latin-subset the UI fonts to woff2 for the web shell.

Reads the TTF files from @expo-google-fonts (same faces native uses) and writes
hashed files to public/fonts/. After running, copy the printed @font-face rules
and preload tags into public/index.html — the family names must stay equal to
src/theme fonts.* so canvas story images and React Native Web agree.
"""
from __future__ import annotations

import hashlib
from pathlib import Path

from fontTools.subset import Options, Subsetter, parse_unicodes
from fontTools.ttLib import TTFont

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "node_modules" / "@expo-google-fonts"
OUT = ROOT / "public" / "fonts"
UNICODES = parse_unicodes(
    "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,"
    "U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"
)
FACES = [
    ("eb-garamond/400Regular/EBGaramond_400Regular.ttf", "EBGaramond_400Regular", "normal", "400"),
    ("eb-garamond/400Regular_Italic/EBGaramond_400Regular_Italic.ttf", "EBGaramond_400Regular_Italic", "italic", "400"),
    ("eb-garamond/500Medium/EBGaramond_500Medium.ttf", "EBGaramond_500Medium", "normal", "500"),
    ("eb-garamond/600SemiBold/EBGaramond_600SemiBold.ttf", "EBGaramond_600SemiBold", "normal", "600"),
    ("im-fell-english/400Regular/IMFellEnglish_400Regular.ttf", "IMFellEnglish_400Regular", "normal", "400"),
    ("im-fell-english/400Regular_Italic/IMFellEnglish_400Regular_Italic.ttf", "IMFellEnglish_400Regular_Italic", "italic", "400"),
    ("im-fell-english-sc/400Regular/IMFellEnglishSC_400Regular.ttf", "IMFellEnglishSC_400Regular", "normal", "400"),
]
RANGE = "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD"


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    for old in OUT.glob("*.woff2"):
        old.unlink()
    for rel, family, style, weight in FACES:
        font = TTFont(SRC / rel)
        opt = Options()
        opt.flavor = "woff2"
        opt.layout_features = ["kern", "liga", "calt"]
        opt.desubroutinize = True
        opt.hinting = False
        subsetter = Subsetter(options=opt)
        subsetter.populate(unicodes=UNICODES)
        subsetter.subset(font)
        tmp = OUT / "_tmp.woff2"
        font.save(tmp)
        data = tmp.read_bytes()
        tmp.unlink()
        name = f"{family}.{hashlib.sha256(data).hexdigest()[:8]}.woff2"
        (OUT / name).write_bytes(data)
        print(f"{family}: {len(data)} bytes -> /fonts/{name}")
        print(
            "@font-face{font-family:'%s';src:url('/fonts/%s') format('woff2');"
            "font-weight:%s;font-style:%s;font-display:swap;unicode-range:%s;}"
            % (family, name, weight, style, RANGE)
        )


if __name__ == "__main__":
    main()
