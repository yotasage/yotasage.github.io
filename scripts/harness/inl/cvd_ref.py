"""Step E1 of docs/inl-dnl/milestones-7.md: the reference values of the Export tab's colour-blind check
(lib/inl/exportTab/palettes.ts), computed once in numpy and stored as lib/inl/exportTab/cvd-reference.json, which the
unit test palettes.test.ts reads.

For each test colour (every palette's colours, the sRGB primaries and secondaries, and a few greys and mid tones):
- the colour as seen with protanopia, deuteranopia and tritanopia: Machado, Oliveira and Fernandes (2009), Table 1,
  severity 1.0, applied to linear sRGB (IEC 61966-2-1), clipped to 0..1 and encoded again;
- the greyscale print: the relative luminance (Rec. 709 weights on linear sRGB) as a grey, encoded;
- CIELAB (D65 white taken as the sRGB matrix applied to 1, 1, 1, so white is a* = b* = 0).

Usage: python cvd_ref.py [out.json]   (default: the fixture path above)
"""
import json
import os
import sys

import numpy as np

MACHADO = {
    "protan": [[0.152286, 1.052583, -0.204868], [0.114503, 0.786281, 0.099216], [-0.003882, -0.048116, 1.051998]],
    "deutan": [[0.367322, 0.860646, -0.227968], [0.280085, 0.672501, 0.047413], [-0.011820, 0.042940, 0.968881]],
    "tritan": [[1.255528, -0.076749, -0.178779], [-0.078411, 0.930809, 0.147602], [0.004733, 0.691367, 0.303900]],
}
SRGB_TO_XYZ = np.array([[0.4124, 0.3576, 0.1805], [0.2126, 0.7152, 0.0722], [0.0193, 0.1192, 0.9505]])
WHITE = SRGB_TO_XYZ @ np.ones(3)

COLOURS = [
    # Okabe & Ito, Tol bright, Tol muted, the greyscale palette's greys
    "#0072B2", "#D55E00", "#009E73", "#CC79A7", "#E69F00", "#56B4E9", "#F0E442", "#000000",
    "#4477AA", "#EE6677", "#228833", "#CCBB44", "#66CCEE", "#AA3377", "#BBBBBB",
    "#CC6677", "#332288", "#DDCC77", "#117733", "#88CCEE", "#882255", "#44AA99", "#999933", "#AA4499",
    "#4D4D4D", "#808080", "#B3B3B3",
    # primaries, secondaries, white, mid tones
    "#FF0000", "#00FF00", "#0000FF", "#FFFF00", "#00FFFF", "#FF00FF", "#FFFFFF", "#7F3F1F", "#1F7F3F", "#3F1F7F",
]


def rgb(hex_):
    h = hex_.lstrip("#")
    return np.array([int(h[i:i + 2], 16) for i in (0, 2, 4)], dtype=np.float64) / 255.0


def to_linear(c):
    return np.where(c <= 0.04045, c / 12.92, ((c + 0.055) / 1.055) ** 2.4)


def from_linear(c):
    c = np.clip(c, 0.0, 1.0)
    return np.where(c <= 0.0031308, c * 12.92, 1.055 * np.power(c, 1 / 2.4) - 0.055)


def lab(c):
    xyz = SRGB_TO_XYZ @ to_linear(c) / WHITE
    e = 216 / 24389
    f = np.where(xyz > e, np.cbrt(xyz), (24389 / 27 * xyz + 16) / 116)
    return [float(116 * f[1] - 16), float(500 * (f[0] - f[1])), float(200 * (f[1] - f[2]))]


def main():
    out_path = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(__file__), "..", "..", "..", "lib", "inl", "exportTab", "cvd-reference.json")
    rows = []
    for h in COLOURS:
        c = rgb(h)
        lin = to_linear(c)
        row = {"hex": h, "lab": lab(c)}
        for k, m in MACHADO.items():
            row[k] = [float(v) for v in from_linear(np.array(m) @ lin)]
        y = float(np.array([0.2126, 0.7152, 0.0722]) @ lin)
        row["grey"] = float(from_linear(np.array([y]))[0])
        rows.append(row)
    doc = {
        "about": "Made by scripts/harness/inl/cvd_ref.py (numpy " + np.__version__ + "); see its header.",
        "machado": MACHADO,
        "colours": rows,
    }
    with open(out_path, "w", encoding="utf-8", newline="\n") as f:
        json.dump(doc, f, indent=1)
        f.write("\n")
    print(f"wrote {len(rows)} colours to {os.path.normpath(out_path)}")


if __name__ == "__main__":
    main()
