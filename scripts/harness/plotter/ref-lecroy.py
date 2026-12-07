"""Dump RigolWFM's reading of LeCroy `.trc` files as JSON (N1b-5's reference check).

Run with `python -E -P ref-lecroy.py out.json file ...` (RigolWFM is found in the user's site folder, added by hand).
Per file: the one trace RigolWFM reads (`lecroy.from_file`; a sequence file's segments as one run, WAVE_ARRAY_2
ignored): name, values as float32 stored as float64 bytes (base64), the time origin and step, the instrument name.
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
    from RigolWFM import lecroy
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)


def b64(a, dtype):
    return base64.b64encode(np.asarray(a).astype(dtype).tobytes()).decode('ascii')


out = {'version': getattr(RigolWFM, '__version__', '?'), 'files': {}}
for path in sys.argv[2:]:
    entry = {}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            h = lecroy.from_file(path).header
            chans = []
            for slot in range(len(h.ch)):
                data = h.channel_data[slot]
                if h.ch[slot].enabled and data is not None:
                    chans.append({'name': str(h.ch[slot].name), 'points': int(len(data)), 'values': b64(data, '<f8')})
            entry = {'x0': float(h.x_origin), 'dx': float(h.x_increment), 'n': int(h.n_pts), 'model': h.model, 'channels': chans}
    except Exception as e:  # noqa: BLE001
        entry['error'] = f'{type(e).__name__}: {e}'
    out['files'][os.path.basename(path)] = entry
with open(sys.argv[1], 'w', encoding='utf-8') as f:
    json.dump(out, f)
print(json.dumps({'ok': True, 'files': len(out['files'])}))
