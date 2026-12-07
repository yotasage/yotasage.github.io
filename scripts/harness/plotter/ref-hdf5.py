"""HDF5 and MATLAB v7.3 files for N1c-1's checks, written and read by h5py (the harness's reference; never the site).

`python -E -P ref-hdf5.py make <dir>`: writes the synthetic files into <dir> and <dir>/made.json with what the reader
must make of each (channel names, X, units, what is listed as not read).
`python -E -P ref-hdf5.py dump <out.json> <file> ...`: h5py's reading of each file, every part named as the plotter's
reader names it (plain HDF5: the path without the leading `/`; MATLAB v7.3: `v`, `s.f`, `s(2).f`, `c{3}`), numeric
parts with MATLAB's dims (the HDF5 shape reversed) and their values in the file's order as float64 bytes (base64;
complex parts with the imaginary part), texts, and what h5py reads as something else.
(h5py and numpy are found in the user's site folder, added by hand as ref-mat5.py does.)
"""

import base64
import json
import os
import site
import sys

sys.path.append(site.getusersitepackages())
try:
    import h5py
    import numpy as np
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)

N = 1000


def b64(a):
    return base64.b64encode(np.ascontiguousarray(a, dtype='<f8').tobytes()).decode('ascii')


def matlab_header(path):
    text = b'MATLAB 7.3 MAT-file, Platform: GLNXA64, Created on: Mon Dec  7 12:00:00 2026 HDF5 schema 1.00 .'
    with open(path, 'r+b') as f:
        f.write(text.ljust(124, b' ') + b'\x00\x02IM')


def cls(obj, name):
    obj.attrs.create('MATLAB_class', np.bytes_(name))


def make(out):
    made = {}
    t = np.arange(N) * 1e-6
    v = np.sin(np.arange(N) / 9.0)

    # 1. Groups, chunked data with gzip and shuffle, Fletcher-32, a big-endian and 64-bit integers, h5py's bool and
    #    complex, units from attributes, a string dataset and root attributes as fields.
    p = os.path.join(out, 'chunked.h5')
    with h5py.File(p, 'w') as f:
        f.attrs['operator'] = 'bench 4'
        f.attrs['gain'] = 2.5
        g = f.create_group('run1')
        g.create_dataset('t', data=t).attrs['units'] = 's'
        g.create_dataset('v', data=v.astype('<f4'), chunks=(128,), compression='gzip', compression_opts=6, shuffle=True)
        g['v'].attrs['unit'] = 'V'
        g.create_dataset('i', data=((np.arange(N) * 977) % 65536 - 32768).astype('>i2'), chunks=(100,), fletcher32=True)
        g.create_dataset('q', data=(np.arange(N, dtype='<i8') * 36028797018963971 + 5))
        g.create_dataset('u', data=(np.arange(N, dtype='<u8') * 71777214294589695 + 1))
        g.create_dataset('b', data=(np.arange(N) % 7 < 3))
        g.create_dataset('z', data=v * np.exp(1j * np.arange(N) / 30))
        g.attrs['units'] = 'A'
        g.create_dataset('w', data=np.cos(np.arange(N) / 5.0))
        f.create_dataset('note', data='made by h5py')
    made['chunked.h5'] = {
        'x': 'run1/t', 'xUnit': 's',
        'channels': ['run1/b', 'run1/i', 'run1/q', 'run1/u', 'run1/v', 'run1/w', 'real(run1/z)', 'imag(run1/z)'],
        'units': {'run1/v': 'V', 'run1/w': 'A', 'run1/i': 'A'},
        'digital': ['run1/b'],
        'fields': {'note': 'made by h5py', '@operator': 'bench 4', '@gain': '2.5'},
    }

    # 2. 2-D both ways: (n, 3) gives columns M[:, k], (2, n) rows W[k, :]; the time axis from dt and t0 attributes;
    #    a 3-D array, a compound table and references listed as not read; a scalar dataset as a field.
    p = os.path.join(out, 'matrix.h5')
    with h5py.File(p, 'w') as f:
        M = np.stack([v, 2 * v, -v], axis=1)
        f.create_dataset('M', data=M, chunks=(64, 3), compression='gzip')
        f.create_dataset('W', data=np.stack([v, 3 * v]), chunks=(1, 256), compression='gzip')
        f['M'].attrs['dt'] = 2e-9
        f['M'].attrs['t0'] = -1e-6
        f.create_dataset('cube', data=np.zeros((4, 5, 6)))
        f.create_dataset('table', data=np.zeros(10, dtype=[('a', '<f8'), ('b', '<i4'), ('c', '<f4')]))
        f.create_dataset('refs', data=np.array([f['M'].ref], dtype=h5py.ref_dtype))
        f.create_dataset('k', data=7.25)
    made['matrix.h5'] = {
        'x': None, 'xUnit': 's', 'rate': 5e8,
        'channels': ['M[:, 0]', 'M[:, 1]', 'M[:, 2]', 'W[0, :]', 'W[1, :]'],
        'notRead': ['cube', 'table', 'refs'],
        'fields': {'k': '7.25', 'M@dt': '2e-9'},
    }

    # 3. A dimension scale as X (not named t); groups deeper than the reader enters; an LZF dataset when h5py has it.
    p = os.path.join(out, 'scales.h5')
    with h5py.File(p, 'w') as f:
        tau = f.create_dataset('tau', data=t * 2)
        tau.make_scale('tau')
        tau.attrs['units'] = 'ms'
        s = f.create_dataset('sig', data=v)
        s.dims[0].attach_scale(tau)
        g = f
        for k in range(10):
            g = g.create_group(f'g{k}')
        g.create_dataset('deep', data=v)
        try:
            f.create_dataset('lzf', data=v, chunks=(100,), compression='lzf')
            lzf = True
        except Exception:  # noqa: BLE001
            lzf = False
    made['scales.h5'] = {
        'x': 'tau', 'xUnit': 'ms', 'channels': ['sig'],
        'notRead': ['g0/g1/g2/g3/g4/g5/g6/g7'] + (['lzf'] if lzf else []),
    }

    # 4. A MATLAB v7.3 layout as MATLAB writes it: MATLAB_class attributes, the 512-byte text block, complex as a
    #    real/imag compound, logical, char, a struct, a struct array and a cell of references into #refs#.
    p = os.path.join(out, 'v73like.mat')
    with h5py.File(p, 'w', userblock_size=512) as f:
        refs = f.create_group('#refs#')
        d = f.create_dataset('t', data=t.reshape(1, -1))
        cls(d, 'double')
        d = f.create_dataset('z', data=np.array([(a, -a / 2) for a in v], dtype=[('real', '<f8'), ('imag', '<f8')]).reshape(1, -1))
        cls(d, 'double')
        d = f.create_dataset('lg', data=(np.arange(N) % 5 < 2).astype('u1').reshape(1, -1))
        cls(d, 'logical')
        d.attrs['MATLAB_int_decode'] = np.int32(1)
        d = f.create_dataset('label', data=np.frombuffer('scope'.encode('utf-16-le'), dtype='<u2').reshape(-1, 1))
        cls(d, 'char')
        d.attrs['MATLAB_int_decode'] = np.int32(2)
        s = f.create_group('s')
        cls(s, 'struct')
        cls(s.create_dataset('v', data=v.reshape(1, -1)), 'double')
        cls(s.create_dataset('k', data=np.array([[3.0]])), 'double')
        sa = f.create_group('sa')
        cls(sa, 'struct')
        el = []
        for k, sign in enumerate([1, -1]):
            e = refs.create_dataset(f's{k}', data=(sign * v).reshape(1, -1))
            cls(e, 'double')
            el.append(e.ref)
        sa.create_dataset('ch', data=np.array(el, dtype=h5py.ref_dtype).reshape(2, 1))
        cl = []
        for k, a in enumerate([v * 2, v * 4]):
            e = refs.create_dataset(f'c{k}', data=a.reshape(1, -1).astype('<f4'))
            cls(e, 'single')
            cl.append(e.ref)
        e = refs.create_dataset('c2', data=np.frombuffer('txt'.encode('utf-16-le'), dtype='<u2').reshape(-1, 1))
        cls(e, 'char')
        cl.append(e.ref)
        d = f.create_dataset('c', data=np.array(cl, dtype=h5py.ref_dtype).reshape(3, 1))
        cls(d, 'cell')
        d = f.create_dataset('sp', data=np.zeros(2))
        sp = f.create_group('spm')
        cls(sp, 'double')
        sp.attrs['MATLAB_sparse'] = np.uint64(2)
    matlab_header(p)
    made['v73like.mat'] = {
        'x': 't', 'xUnit': 's',
        'channels': ['real(z)', 'imag(z)', 'lg', 's.v', 'sa(1).ch', 'sa(2).ch', 'c{1}', 'c{2}'],
        'digital': ['lg'],
        'notRead': ['spm', 'sp'],
        'fields': {'label': 'scope', 's.k': '3', 'c{3}': 'txt'},
    }

    # 5. Hostile: a cell that holds itself (the reader stops two levels down), beside a time vector and a channel.
    p = os.path.join(out, 'loop.mat')
    with h5py.File(p, 'w', userblock_size=512) as f:
        refs = f.create_group('#refs#')
        cls(f.create_dataset('t', data=t.reshape(1, -1)), 'double')
        cls(f.create_dataset('v', data=v.reshape(1, -1)), 'double')
        loop = refs.create_dataset('loop', shape=(1, 1), dtype=h5py.ref_dtype)
        cls(loop, 'cell')
        loop[0, 0] = loop.ref
        c = f.create_dataset('c', data=np.array([[loop.ref]], dtype=h5py.ref_dtype))
        cls(c, 'cell')
    matlab_header(p)
    made['loop.mat'] = {'x': 't', 'xUnit': 's', 'channels': ['v'], 'notRead': ['c{1}{1}']}

    with open(os.path.join(out, 'made.json'), 'w', encoding='utf-8') as fh:
        json.dump(made, fh)
    print(json.dumps({'ok': True, 'files': sorted(made)}))


def numeric(ds, path, out):
    a = ds[()]
    if isinstance(a, np.ndarray) and a.dtype.names:
        names = [n.lower() for n in a.dtype.names]
        pairs = [('real', 'imag'), ('r', 'i'), ('re', 'im')]
        if len(names) == 2 and tuple(names) in pairs:
            a = a[a.dtype.names[0]] + 1j * a[a.dtype.names[1]].astype('f8')
        else:
            out[path] = {'other': 'compound'}
            return
    a = np.asarray(a)
    if a.dtype.kind not in 'biufc':
        out[path] = {'other': str(a.dtype)}
        return
    flat = a.ravel(order='C')
    e = {'shape': list(reversed(a.shape)) or [1, 1], 'logical': a.dtype.kind == 'b', 're': b64(flat.real.astype('f8'))}
    if a.dtype.kind == 'c':
        e['im'] = b64(flat.imag.astype('f8'))
    out[path] = e


def plain(f):
    out = {}

    def visit(name, obj):
        if isinstance(obj, h5py.Dataset):
            if obj.dtype.kind in 'biufcV' and obj.shape is not None:
                numeric(obj, name, out)
            elif obj.dtype.kind in 'SUO':
                out[name] = {'other': 'text'}
    f.visititems(visit)
    return out


def mat_class(obj):
    c = obj.attrs.get('MATLAB_class')
    return c.decode() if isinstance(c, bytes) else (str(c) if c is not None else '')


def mat(f):
    out = {}

    def walk(obj, path, depth):
        c = mat_class(obj)
        if isinstance(obj, h5py.Group):
            if c != 'struct' or 'MATLAB_sparse' in obj.attrs or depth >= 2:
                out[path] = {'other': c or 'group'}
                return
            for k in obj.keys():
                child = obj[k]
                if isinstance(child, h5py.Dataset) and not mat_class(child) and child.dtype == h5py.ref_dtype:
                    refs = child[()].ravel(order='C')
                    for i, r in enumerate(refs):
                        base = path if len(refs) == 1 else f'{path}({i + 1})'
                        walk(f[r], f'{base}.{k}', depth + 1)
                else:
                    walk(child, f'{path}.{k}', depth + 1)
            return
        if 'MATLAB_empty' in obj.attrs:
            return
        if c == 'cell':
            if depth >= 2:
                out[path] = {'other': 'cell'}
                return
            for i, r in enumerate(obj[()].ravel(order='C')):
                walk(f[r], f'{path}{{{i + 1}}}', depth + 1)
        elif c == 'char':
            a = obj[()]
            out[path] = {'text': ''.join(chr(x) for x in np.asarray(a).ravel(order='C'))}
        elif c in ('double', 'single', 'int8', 'uint8', 'int16', 'uint16', 'int32', 'uint32', 'int64', 'uint64', 'logical'):
            numeric(obj, path, out)
            if c == 'logical' and path in out and 're' in out[path]:
                out[path]['logical'] = True
        else:
            out[path] = {'other': c}

    for k in f.keys():
        if k not in ('#refs#', '#subsystem#'):
            walk(f[k], k, 0)
    return out


def dump(target, paths):
    res = {'version': h5py.__version__, 'hdf5': h5py.version.hdf5_version, 'files': {}}
    for p in paths:
        entry = {}
        try:
            with h5py.File(p, 'r') as f:
                entry = {'parts': mat(f) if f.userblock_size >= 512 and open(p, 'rb').read(7) == b'MATLAB ' else plain(f)}
        except Exception as e:  # noqa: BLE001
            entry = {'error': f'{type(e).__name__}: {e}'}
        res['files'][os.path.basename(p)] = entry
    with open(target, 'w', encoding='utf-8') as fh:
        json.dump(res, fh)
    print(json.dumps({'ok': True, 'files': len(paths)}))


if sys.argv[1] == 'make':
    make(sys.argv[2])
else:
    dump(sys.argv[2], sys.argv[3:])
