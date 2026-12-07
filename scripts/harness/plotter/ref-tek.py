"""Dump RigolWFM's reading of Tektronix `.wfm` and `.isf` files as JSON (N1b-4's reference check).

Run with `python -E -P ref-tek.py out.json file ...` (RigolWFM is found in the user's site folder, added by hand).
Per `.wfm` file: every FastFrame frame (RigolWFM's `tek.from_file(path, frame)`), each with its analog traces (name,
values as float32 stored as float64 bytes, base64), the time origin and step, and the digital lines (uint8 0/1, base64).
Per `.isf` file: the same for its one trace (`isf.from_file`).
"""

import base64
import json
import os
import site
import sys
import warnings

sys.path.append(site.getusersitepackages())
try:
    import numpy as np
    import RigolWFM
    from RigolWFM import isf, tek
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)


def b64(a, dtype):
    return base64.b64encode(np.asarray(a).astype(dtype).tobytes()).decode('ascii')


def traces(h):
    out = []
    for slot in range(len(h.ch)):
        ch = h.ch[slot]
        data = h.channel_data[slot]
        if not ch.enabled or data is None:
            continue
        out.append({'name': str(ch.name), 'points': int(len(data)), 'values': b64(data, '<f8')})
    return out


def frame_entry(w):
    h = w.header
    e = {'x0': float(h.x_origin), 'dx': float(h.x_increment), 'n': int(h.n_pts), 'channels': traces(h)}
    logic = getattr(w, 'logic_channels', None)
    if logic:
        e['logic'] = {str(k): b64(v, 'u1') for k, v in logic.items()}
    return e


out = {'version': getattr(RigolWFM, '__version__', '?'), 'files': {}}
for path in sys.argv[2:]:
    entry = {}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            if path.lower().endswith('.isf'):
                entry['frames'] = [frame_entry(isf.from_file(path))]
            else:
                first = tek.from_file(path, 0)
                count = int(getattr(first.header, 'frame_count', 1) or 1)
                entry['frames'] = [frame_entry(first)] + [frame_entry(tek.from_file(path, k)) for k in range(1, count)]
    except Exception as e:  # noqa: BLE001
        entry['error'] = f'{type(e).__name__}: {e}'
    out['files'][os.path.basename(path)] = entry
with open(sys.argv[1], 'w', encoding='utf-8') as f:
    json.dump(out, f)
print(json.dumps({'ok': True, 'files': len(out['files'])}))
