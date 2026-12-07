# N1d-5: reference values of version 1 Touchstone files for check-touchstone.mjs, read separately from the site's
# reader. Mode "plain" (the standard library only, so it runs with `python -I`): comments cut at "!", the first
# option line read, every other line's numbers flattened, records of 1 + 2 N^2 numbers (N from the .snp name), a 2-port
# noise block cut where the frequency stops increasing. Mode "skrf": scikit-rf's Network (only when it is installed;
# the harness never installs it; run with `-E -P`, as it lives in the user's site-packages). Prints one JSON line:
# {"reader", "files": [{"path", "ports", "param", "points", "freq", "entries": [{"db", "deg"}] row-major}]}.
# Files are read as data only.
import json
import math
import re
import sys

SCALE = {"hz": 1.0, "khz": 1e3, "mhz": 1e6, "ghz": 1e9}
FLOOR = 1e-18


def plain_read(path):
    ports = int(re.search(r"\.s(\d+)p$", path, re.I).group(1))
    unit, param, fmt = "ghz", "S", "ma"
    seen = False
    nums = []
    with open(path, "r", encoding="utf-8", errors="replace") as fh:
        for line in fh:
            line = line.split("!", 1)[0].strip()
            if not line:
                continue
            if line.startswith("#"):
                if not seen:
                    seen = True
                    for t in line[1:].lower().split():
                        if t in SCALE:
                            unit = t
                        elif t in ("s", "y", "z", "h", "g"):
                            param = t.upper()
                        elif t in ("db", "ma", "ri"):
                            fmt = t
                continue
            if line.startswith("["):
                continue
            nums.extend(float(t) for t in line.split())
    L = 1 + 2 * ports * ports
    n = len(nums) // L
    if ports == 2:
        for k in range(1, n):
            if nums[k * L] <= nums[(k - 1) * L]:
                n = k
                break
    freq = [nums[k * L] * SCALE[unit] for k in range(n)]
    # Row-major entry (i, j) -> its pair in the record: a 2-port is written 11 21 12 22.
    order = [0, 2, 1, 3] if ports == 2 else list(range(ports * ports))
    entries = []
    for e in range(ports * ports):
        db, deg = [], []
        for k in range(n):
            x = nums[k * L + 1 + 2 * order[e]]
            y = nums[k * L + 2 + 2 * order[e]]
            if fmt == "ri":
                m = math.hypot(x, y)
                db.append(20 * math.log10(max(m, FLOOR)))
                deg.append(math.degrees(math.atan2(y, x)))
            elif fmt == "ma":
                db.append(20 * math.log10(max(abs(x), FLOOR)))
                deg.append(y + 180 if x < 0 else y)
            else:
                db.append(x)
                deg.append(y)
        entries.append({"db": db, "deg": deg})
    return {"path": path, "ports": ports, "param": param, "points": n, "freq": freq, "entries": entries}


def skrf_read(path):
    import numpy as np
    import skrf

    nw = skrf.Network(path)
    s = nw.s
    ports = s.shape[1]
    mag = np.maximum(np.abs(s), FLOOR)
    entries = []
    for i in range(ports):
        for j in range(ports):
            entries.append({"db": (20 * np.log10(mag[:, i, j])).tolist(), "deg": np.degrees(np.angle(s[:, i, j])).tolist()})
    return {"path": path, "ports": ports, "param": "S", "points": int(s.shape[0]), "freq": nw.f.tolist(), "entries": entries}


def main():
    mode = sys.argv[1]
    out = {"reader": "scikit-rf" if mode == "skrf" else "the plain-Python reference", "files": []}
    for p in sys.argv[2:]:
        out["files"].append(skrf_read(p) if mode == "skrf" else plain_read(p))
    print(json.dumps(out))


main()
