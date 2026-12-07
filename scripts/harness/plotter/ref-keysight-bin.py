"""Dump RigolWFM's reading of Keysight/Agilent and Rigol `.bin` files as JSON (N1b-2's reference check).

Run with `python -I ref-keysight-bin.py out.json file.bin ...` (isolated mode; RigolWFM is found in the user's site
folder, added by hand because -I leaves it out). Per file: every enabled channel's name, point count, first time,
time step and values (float64 bytes, base64), plus the raw codes where RigolWFM keeps them (uint8, base64).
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
    from RigolWFM.wfm import Wfm
    import RigolWFM
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)

out = {'version': getattr(RigolWFM, '__version__', '?'), 'files': {}}
for path in sys.argv[2:]:
    entry = {'channels': []}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            w = Wfm.from_file(path)
        for ch in w.channels:
            if not getattr(ch, 'enabled', True) or ch.times is None or ch.volts is None:
                continue
            t = np.asarray(ch.times, dtype=np.float64)
            v = np.asarray(ch.volts, dtype=np.float64)
            c = {
                'name': str(ch.name),
                'points': int(len(v)),
                't0': float(t[0]) if len(t) else None,
                'dt': float(t[1] - t[0]) if len(t) > 1 else None,
                'tLast': float(t[-1]) if len(t) else None,
                'values': base64.b64encode(v.astype('<f8').tobytes()).decode('ascii'),
            }
            raw = getattr(ch, 'raw', None)
            if raw is not None and getattr(raw, 'dtype', None) is not None and raw.dtype == np.uint8:
                c['raw'] = base64.b64encode(np.asarray(raw).tobytes()).decode('ascii')
            entry['channels'].append(c)
    except Exception as e:  # noqa: BLE001
        entry['error'] = f'{type(e).__name__}: {e}'
    out['files'][os.path.basename(path)] = entry
with open(sys.argv[1], 'w', encoding='utf-8') as f:
    json.dump(out, f)
print(json.dumps({'ok': True, 'files': len(out['files'])}))
