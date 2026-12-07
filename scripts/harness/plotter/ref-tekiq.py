# N1d-2: an independent reading of a Tektronix .tiq with numpy (the iqtools package is GPL-3.0 and not installed; this
# follows the documented layout of docs/plotter/notes-N1d.md 3.1 only). Run by check-tekiq.mjs with `python -E -P`:
#   ref-tekiq.py <file.tiq> <index> [<index> ...]
# Prints one JSON line: the header's count, rate, centre and scale, I and Q in volts at the indices (float64 repr), and
# the sums of I*I and Q*Q over every sample. Reads the file as data only.
import json
import re
import sys
import xml.etree.ElementTree as ET

try:
    import numpy as np
except Exception as e:  # noqa: BLE001
    print(json.dumps({"missing": f"numpy: {e}"}))
    sys.exit(0)

path = sys.argv[1]
idx = [int(a) for a in sys.argv[2:]]
with open(path, "rb") as f:
    first = f.read(64).decode("latin-1")
    offset = int(re.match(r'<DataFile offset="(\d{9})"', first).group(1))
    f.seek(0)
    head = f.read(offset).decode("latin-1")

# The header's XML runs from line 2 to </DataSetsCollection>.
start = head.index("<DataSetsCollection")
end = head.index("</DataSetsCollection>") + len("</DataSetsCollection>")
root = ET.fromstring(head[start:end])
ns = {"t": "http://www.tektronix.com"}
desc = root.find("t:DataSets/t:DataDescription", ns)
prod = root.find("t:DataSets/t:ProductSpecific", ns)
n = int(desc.find("t:NumberSamples", ns).text)
rate = float(desc.find("t:SamplingFrequency", ns).text)
scale = float(desc.find("t:Scaling", ns).text)
fmt = desc.find("t:NumberFormat", ns).text
endian = desc.find("t:Endian", ns).text
centre = float(prod.find("t:Frequency", ns).text)
dt = np.dtype(("<" if endian == "Little" else ">") + ("i4" if fmt == "Int32" else "i2"))
raw = np.fromfile(path, dtype=dt, count=2 * n, offset=offset)
iq = raw.astype(np.float64) * scale
i = iq[0::2]
q = iq[1::2]
print(json.dumps({
    "n": n, "rate": rate, "centre": centre, "scale": scale, "format": fmt, "endian": endian, "model": prod.get("name"),
    "values": [[repr(float(i[k])), repr(float(q[k]))] for k in idx],
    "powerI": repr(float(np.dot(i, i))), "powerQ": repr(float(np.dot(q, q))),
}))
