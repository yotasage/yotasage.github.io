"""Dump scipy.io.loadmat's reading of MATLAB v5 `.mat` files as JSON (N1b-6's reference check).

Run with `python -E -P ref-mat5.py out.json file ...` (scipy is found in the user's site folder, added by hand).
Per file, every part named as the plotter's reader names it (`v`, `s.f`, `s(2).f`, `c{3}`, column-major order):
numeric arrays with their shape and values as float64 bytes (base64; integers converted to float64 as the reader
does), the imaginary part when complex, whether logical; texts; the class of what scipy reads as something else.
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
    import scipy
    import scipy.io as sio
    import scipy.sparse as ssp
    from scipy.io.matlab import MatlabFunction, MatlabObject, MatlabOpaque
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f8').tobytes()).decode('ascii')


def walk(path, v, out, depth=0):
    if depth > 6:
        return
    if ssp.issparse(v):
        out[path] = {'other': 'sparse'}
    elif isinstance(v, MatlabFunction):
        out[path] = {'other': 'function'}
    elif isinstance(v, (MatlabObject, MatlabOpaque)):
        out[path] = {'other': 'object'}
    elif isinstance(v, np.ndarray) and v.dtype.names:
        flat = v.flatten(order='F')
        for k, el in enumerate(flat):
            base = path if flat.size == 1 else f'{path}({k + 1})'
            for f in v.dtype.names:
                walk(f'{base}.{f}', el[f], out, depth + 1)
    elif isinstance(v, np.ndarray) and v.dtype == object:
        for k, el in enumerate(v.flatten(order='F')):
            walk(f'{path}{{{k + 1}}}', el, out, depth + 1)
    elif isinstance(v, np.ndarray) and v.dtype.kind in 'U':
        out[path] = {'text': '; '.join(str(s).rstrip() for s in v.flatten(order='F'))}
    elif isinstance(v, np.ndarray) and v.dtype.kind in 'biufc':
        flat = v.flatten(order='F')
        e = {'shape': list(v.shape), 'dtype': str(v.dtype), 'logical': v.dtype.kind == 'b', 're': b64(flat.real.astype('f8'))}
        if v.dtype.kind == 'c':
            e['im'] = b64(flat.imag.astype('f8'))
        out[path] = e
    else:
        out[path] = {'other': type(v).__name__}


out = {'version': scipy.__version__, 'files': {}}
for path in sys.argv[2:]:
    entry = {}
    try:
        with warnings.catch_warnings():
            warnings.simplefilter('ignore')
            d = sio.loadmat(path, squeeze_me=False, struct_as_record=True, chars_as_strings=True)
        parts = {}
        for name, v in d.items():
            if not name.startswith('__'):
                walk(name, v, parts)
        entry = {'parts': parts}
    except Exception as e:  # noqa: BLE001
        entry['error'] = f'{type(e).__name__}: {e}'
    out['files'][os.path.basename(path)] = entry
with open(sys.argv[1], 'w', encoding='utf-8') as f:
    json.dump(out, f)
print(json.dumps({'ok': True, 'files': len(out['files'])}))
