"""Real files for the plotter harness, written by numpy/scipy/pandas (and h5py, pyarrow, npTDMS when installed).

Usage: py -3.14 make_real.py <outdir>. Writes expect.json with what each file holds, for check.mjs to compare.
Every optional writer is skipped with a note when its package is missing.
"""

import json
import os
import sys

import numpy as np

out = sys.argv[1]
os.makedirs(out, exist_ok=True)
expect = {}
notes = []

n = 1000
t = np.arange(n) * 1e-6
v = np.sin(2 * np.pi * 1e3 * t)
i_a = 1e-3 * np.cos(2 * np.pi * 1e3 * t)
probe = [0, 1, 250, 999]


def rec(name, **kw):
    expect[name] = kw


# .npy: 1-D float64 and 2-D float32 (C order)
np.save(os.path.join(out, 'py_1d_f8.npy'), v)
rec('py_1d_f8.npy', n=n, columns={'v': {str(k): float(v[k]) for k in probe}})
m = np.stack([t, v, i_a], axis=1).astype(np.float32)
np.save(os.path.join(out, 'py_2d_f4.npy'), m)
rec('py_2d_f4.npy', n=n, columns={f'col_{c}': {str(k): float(m[k, c]) for k in probe} for c in range(3)})

# .npz: plain (stored) and compressed (deflate)
np.savez(os.path.join(out, 'py_savez.npz'), t=t, v=v, i=i_a)
np.savez_compressed(os.path.join(out, 'py_savez_compressed.npz'), t=t, v=v, i=i_a)
for f in ('py_savez.npz', 'py_savez_compressed.npz'):
    rec(f, n=n, x={str(k): float(t[k]) for k in probe},
        columns={'v': {str(k): float(v[k]) for k in probe}, 'i': {str(k): float(i_a[k]) for k in probe}})

# WAV: int16 stereo and float32 mono
try:
    from scipy.io import wavfile
    st = np.stack([np.round(v * 16000), np.round(-v * 8000)], axis=1).astype(np.int16)
    wavfile.write(os.path.join(out, 'py_int16_stereo.wav'), 48000, st)
    rec('py_int16_stereo.wav', n=n, fs=48000,
        columns={'Ch 1': {str(k): int(st[k, 0]) / 32768 for k in probe}, 'Ch 2': {str(k): int(st[k, 1]) / 32768 for k in probe}})
    wavfile.write(os.path.join(out, 'py_float32_mono.wav'), 44100, v.astype(np.float32))
    rec('py_float32_mono.wav', n=n, fs=44100, columns={'Audio': {str(k): float(np.float32(v[k])) for k in probe}})
except ImportError as e:
    notes.append(f'WAV skipped: {e}')

# CSV as Excel writes it in Norwegian: semicolons, decimal commas, UTF-8 BOM, CRLF
try:
    import pandas as pd
    df = pd.DataFrame({'Tid (s)': t, 'Spenning (V)': v, 'Strøm (A)': i_a})
    df.to_csv(os.path.join(out, 'py_excel_no.csv'), sep=';', decimal=',', index=False,
              encoding='utf-8-sig', lineterminator='\r\n')
    rec('py_excel_no.csv', n=n, x={str(k): float(t[k]) for k in probe},
        columns={'Spenning': {str(k): float(v[k]) for k in probe}, 'Strøm': {str(k): float(i_a[k]) for k in probe}})
except ImportError as e:
    notes.append(f'CSV skipped: {e}')

# HDF5, Parquet, TDMS: no reader in lib/waveforms yet (N1); written so later steps have them
try:
    import h5py
    with h5py.File(os.path.join(out, 'py_data.h5'), 'w') as h:
        g = h.create_group('run1')
        g.create_dataset('t', data=t)
        g.create_dataset('v', data=v)
        g['v'].attrs['unit'] = 'V'
    rec('py_data.h5', n=n, reader=None)
except ImportError as e:
    notes.append(f'HDF5 skipped: {e}')
try:
    import pyarrow as pa
    import pyarrow.parquet as pq
    pq.write_table(pa.table({'t': t, 'v': v, 'i': i_a}), os.path.join(out, 'py_data.parquet'))
    rec('py_data.parquet', n=n, reader=None)
except ImportError as e:
    notes.append(f'Parquet skipped: {e}')
try:
    from nptdms import ChannelObject, TdmsWriter
    with TdmsWriter(os.path.join(out, 'py_data.tdms')) as w:
        w.write_segment([ChannelObject('run1', 'v', v, properties={'wf_increment': 1e-6, 'unit_string': 'V'})])
    rec('py_data.tdms', n=n, reader=None)
except ImportError as e:
    notes.append(f'TDMS skipped: {e}')

with open(os.path.join(out, 'expect.json'), 'w', encoding='utf-8') as f:
    json.dump({'files': expect, 'notes': notes}, f, indent=1)
print(json.dumps({'files': sorted(expect), 'notes': notes}))
