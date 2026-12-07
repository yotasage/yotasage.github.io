"""N1c-2: npTDMS's reading of TDMS files, the reference of check-tdms.mjs (harness only; npTDMS is LGPL-3.0 and never
part of the site). Usage: python ref-tdms.py <out.json> <file.tdms> ... Writes, per file, every channel's values as
float64 (base64): scaled as npTDMS scales them, and unscaled (`raw`) where npTDMS can give them; time stamp channels as
seconds from their first value, computed from the raw seconds and 2^-64 fractions; the waveform properties and the
start time's raw seconds and fraction. Prints {"missing": ...} when npTDMS cannot be imported.
"""

import base64
import json
import os
import sys

try:
    import numpy as np
    import nptdms
    from nptdms import TdmsFile
except ImportError as e:  # pragma: no cover
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f8').tobytes()).decode('ascii')


def values(d):
    if d.dtype.names and 'seconds' in d.dtype.names:
        s = d['seconds'].astype(object)
        f = d['second_fractions'].astype(object)
        if len(s) == 0:
            return {'ts': True, 're': b64(np.zeros(0))}
        s0 = int(s[0])
        f0 = int(f[0]) / 2**64
        rel = np.array([float(int(si) - s0) + int(fi) / 2**64 - f0 for si, fi in zip(s, f)], dtype='f8')
        return {'ts': True, 're': b64(rel), 's0': str(s0), 'f0': str(int(f[0]))}
    if np.iscomplexobj(d):
        return {'re': b64(d.real.astype('f8')), 'im': b64(d.imag.astype('f8'))}
    return {'re': b64(d.astype('f8'))}


def main():
    out = sys.argv[1]
    files = {}
    for path in sys.argv[2:]:
        name = os.path.basename(path)
        try:
            f = TdmsFile.read(path, raw_timestamps=True)
            chans = []
            for g in f.groups():
                for c in g.channels():
                    e = {'group': g.name, 'channel': c.name}
                    try:
                        d = c[:]
                        if d.dtype.kind in 'OUS':
                            e['text'] = True
                        else:
                            e.update(values(d))
                    except Exception as ex:  # noqa: BLE001
                        e['error'] = str(ex)
                    try:
                        r = c.read_data(scaled=False)
                        if isinstance(r, np.ndarray) and r.dtype.kind in 'iufb':
                            e['raw'] = b64(r.astype('f8'))
                    except Exception:  # noqa: BLE001
                        pass
                    p = c.properties
                    st = p.get('wf_start_time')
                    if st is not None and hasattr(st, 'seconds'):
                        e['start'] = [str(st.seconds), str(st.second_fractions)]
                    for k in ('wf_increment', 'wf_start_offset'):
                        if k in p:
                            e[k] = float(p[k])
                    chans.append(e)
            files[name] = {'channels': chans}
        except Exception as ex:  # noqa: BLE001
            files[name] = {'error': str(ex)}
    with open(out, 'w', encoding='utf-8') as fh:
        json.dump({'version': nptdms.__version__ if hasattr(nptdms, '__version__') else '?', 'files': files}, fh)
    print(json.dumps({'ok': len(files)}))


main()
