"""Parquet files for N1c-3's checks, written and read by pyarrow (the harness's reference; never the site).

`python -E -P ref-parquet.py make <dir>`: writes the synthetic files into <dir> and <dir>/made.json with what the
reader must make of each (X, channels, what is listed as not read, or the refusal).
`python -E -P ref-parquet.py dump <out.json> <file> ...`: pyarrow's reading of each file mapped by the reader's rules
(docs/plotter/notes-N1c.md, N1c-3), worked out here on their own: X from the first timestamp or date column (relative
seconds, exact from the stored integers; its origin from Python's own UTC or local-time conversion), else a numeric
column named t/time/timestamp, else the row number; rows whose X is null left out; numeric, decimal, half-float and
time-of-day columns as float64, booleans as 0/1, nulls as NaN; every value as float64 bytes (base64).
(pyarrow and numpy are found in the user's site folder, added by hand as ref-mat5.py does.)
"""

import base64
import datetime
import decimal
import json
import math
import os
import re
import site
import sys

sys.path.append(site.getusersitepackages())
try:
    import numpy as np
    import pyarrow as pa
    import pyarrow.parquet as pq
except Exception as e:  # noqa: BLE001
    print(json.dumps({'missing': str(e)}))
    sys.exit(0)

N = 1000
TIME_NAMES = re.compile(r'^(t|time|timestamp)$', re.I)
PER_SECOND = {'ms': 1000, 'us': 1000000, 'ns': 1000000000}


def b64(values):
    return base64.b64encode(np.asarray(values, dtype='<f8').tobytes()).decode('ascii')


def lzo(path, names):
    """Marks the named columns' chunks as LZO (codec 3) in an uncompressed file's footer: path_in_schema [name] is
    followed by the codec field (compact protocol: list header 0x18, the name, then 0x15 0x00 for UNCOMPRESSED)."""
    data = bytearray(open(path, 'rb').read())
    for name in names:
        pat = bytes([0x18, len(name)]) + name.encode() + bytes([0x15, 0x00])
        at = data.find(pat)
        hits = 0
        while at >= 0:
            data[at + len(pat) - 1] = 0x06
            hits += 1
            at = data.find(pat, at + 1)
        if hits == 0:
            raise RuntimeError(f'codec of {name} not found')
    open(path, 'wb').write(bytes(data))


def make(out):
    os.makedirs(out, exist_ok=True)
    made = {}
    rng = np.random.default_rng(7)
    t0 = 1_765_100_000_123_456_789  # ns since the epoch (December 2025)
    ns = t0 + np.arange(N, dtype=np.int64) * 1_000_003 + rng.integers(0, 999, N)

    def write(name, table, **kw):
        pq.write_table(table, os.path.join(out, name), **kw)

    # Every numeric type, several row groups, Snappy, nulls, and the columns not read.
    nulls = np.zeros(N, dtype=bool)
    nulls[::37] = True
    f64 = rng.normal(size=N)
    f64[5] = np.nan
    f64[6] = np.inf
    big = (rng.integers(-2**62, 2**62, N, dtype=np.int64))
    types = pa.table({
        'ts': pa.array(ns // 1000, pa.timestamp('us')),
        'i8': pa.array(rng.integers(-128, 127, N), pa.int8()),
        'i16': pa.array(rng.integers(-32768, 32767, N), pa.int16()),
        'i32': pa.array(rng.integers(-2**31, 2**31 - 1, N), pa.int32(), mask=nulls),
        'i64': pa.array(big, pa.int64()),
        'u8': pa.array(rng.integers(0, 255, N), pa.uint8()),
        'u16': pa.array(rng.integers(0, 65535, N), pa.uint16()),
        'u32': pa.array(rng.integers(0, 2**32 - 1, N, dtype=np.uint64), pa.uint32()),
        'u64': pa.array(rng.integers(0, 2**63, N, dtype=np.uint64) * 2 + 1, pa.uint64()),
        'f32': pa.array(rng.normal(size=N).astype(np.float32), pa.float32()),
        'f64': pa.array(f64, pa.float64(), mask=nulls),
        'f16': pa.array(rng.normal(size=N).astype(np.float16), pa.float16()),
        'dec': pa.array([decimal.Decimal(int(v)).scaleb(-3) for v in rng.integers(-10**9, 10**9, N)], pa.decimal128(12, 3)),
        'tod': pa.array(rng.integers(0, 86_400_000_000, N), pa.time64('us')),
        'flag': pa.array(rng.integers(0, 2, N).astype(bool), pa.bool_(), mask=nulls),
        'when': pa.array(ns // 1_000_000, pa.timestamp('ms', tz='UTC')),
        'label': pa.array([f'row {i}' for i in range(N)], pa.string()),
        'blob': pa.array([bytes([i % 256]) for i in range(N)], pa.binary()),
        'lst': pa.array([[i, i + 1] for i in range(N)], pa.list_(pa.int32())),
        'st': pa.array([{'a': i} for i in range(N)], pa.struct([('a', pa.int32())])),
        'mp': pa.array([[('k', i)] for i in range(N)], pa.map_(pa.string(), pa.int32())),
    }).replace_schema_metadata({'source': 'ref-parquet.py', 'pandas': json.dumps({'pandas_version': '3.0.0', 'index_columns': [{'kind': 'range'}]})})
    write('types.parquet', types, compression='snappy', row_group_size=300)
    made['types.parquet'] = {
        'x': 'ts', 'local': True,
        'channels': ['i8', 'i16', 'i32', 'i64', 'u8', 'u16', 'u32', 'u64', 'f32', 'f64', 'f16', 'dec', 'tod', 'flag'],
        'digital': ['flag'], 'notRead': ['when', 'label', 'blob', 'lst', 'st', 'mp'],
        'fields': {'source': 'ref-parquet.py', 'pandas': 'pandas 3.0.0; index range', 'Compression': 'Snappy'},
    }

    # Each codec pyarrow writes; dictionary encoding and data page v2 on some.
    v = rng.normal(size=N)
    for codec, word in [('none', 'none'), ('snappy', 'Snappy'), ('gzip', 'gzip'), ('zstd', 'zstd'), ('brotli', 'Brotli'), ('lz4', 'LZ4')]:
        tab = pa.table({'time': pa.array(ns // 1_000_000, pa.timestamp('ms', tz='UTC')), 'v': v, 'n': pa.array(np.arange(N) % 7, pa.int64())})
        write(f'codec-{codec}.parquet', tab, compression=codec, row_group_size=400, data_page_version='2.0' if codec in ('zstd', 'lz4') else '1.0', use_dictionary=codec != 'none')
        made[f'codec-{codec}.parquet'] = {'x': 'time', 'local': False, 'channels': ['v', 'n'], 'notRead': [], 'fields': {'Compression': word}}

    # Every time unit, zoned and local; INT96; dates.
    for unit in ('ms', 'us', 'ns'):
        for tz in (None, 'UTC'):
            raw = ns // (10 ** {'ms': 6, 'us': 3, 'ns': 0}[unit])
            name = f'ts-{unit}-{"utc" if tz else "local"}.parquet'
            write(name, pa.table({'stamp': pa.array(raw, pa.timestamp(unit, tz=tz)), 'v': v}), row_group_size=512)
            made[name] = {'x': 'stamp', 'local': tz is None, 'channels': ['v'], 'notRead': []}
    write('ts-int96.parquet', pa.table({'stamp': pa.array(ns, pa.timestamp('ns')), 'v': v}), use_deprecated_int96_timestamps=True)
    made['ts-int96.parquet'] = {'x': 'stamp', 'local': False, 'int96': True, 'channels': ['v'], 'notRead': []}
    days = 20_000 + np.arange(N, dtype=np.int32)
    write('date.parquet', pa.table({'day': pa.array(days, pa.date32()), 'v': v}))
    made['date.parquet'] = {'x': 'day', 'local': True, 'channels': ['v'], 'notRead': []}

    # X from a column named t; from the row number; rows with a null time left out.
    write('named-t.parquet', pa.table({'v': v, 't': np.arange(N) * 1e-3}))
    made['named-t.parquet'] = {'x': 't', 'channels': ['v'], 'notRead': []}
    write('rows.parquet', pa.table({'a': v, 'b': pa.array(np.arange(N), pa.int16())}), row_group_size=128)
    made['rows.parquet'] = {'x': None, 'channels': ['a', 'b'], 'notRead': []}
    tmask = np.zeros(N, dtype=bool)
    tmask[[0, 10, 500, 999]] = True
    write('null-time.parquet', pa.table({'time': pa.array(ns, pa.timestamp('ns', tz='UTC'), mask=tmask), 'v': v}), row_group_size=300)
    made['null-time.parquet'] = {'x': 'time', 'local': False, 'channels': ['v'], 'notRead': [], 'leftOut': 4}

    # Refusals: only texts; LZO on one column (listed) and on every column (the file).
    write('strings.parquet', pa.table({'s': pa.array(['a', 'b']), 'l': pa.array([[1], [2]])}))
    made['strings.parquet'] = {'refused': 'not-read'}
    write('lzo-one.parquet', pa.table({'time': pa.array(ns // 1000, pa.timestamp('us', tz='UTC')), 'good': v, 'packed': v}), compression='none', use_dictionary=False)
    lzo(os.path.join(out, 'lzo-one.parquet'), ['packed'])
    made['lzo-one.parquet'] = {'x': 'time', 'local': False, 'channels': ['good'], 'notRead': ['packed'], 'skipRef': True}
    write('lzo-all.parquet', pa.table({'v1': v, 'v2': v}), compression='none', use_dictionary=False)
    lzo(os.path.join(out, 'lzo-all.parquet'), ['v1', 'v2'])
    made['lzo-all.parquet'] = {'refused': 'parquet-codec', 'codec': 'LZO'}

    # Many rows in a few bytes (a constant, run-length encoded): the row cap must refuse it before allocating.
    write('many-rows.parquet', pa.table({'c': pa.array(np.zeros(4_000_000, dtype=np.int8))}), compression='zstd', row_group_size=2_000_000)
    made['many-rows.parquet'] = {'x': None, 'channels': ['c'], 'notRead': [], 'rows': 4_000_000, 'noRef': True}
    with open(os.path.join(out, 'made.json'), 'w') as f:
        json.dump(made, f, indent=1)
    print(json.dumps({'ok': True, 'files': sorted(made)}))


def classify(field, phys):
    t = field.type
    if phys == 'INT96':
        return ('time', 1_000_000_000, 1, False)
    if pa.types.is_timestamp(t):
        return ('time', PER_SECOND[t.unit], 1, t.tz is None)
    if pa.types.is_date32(t):
        return ('time', 1, 86400, True)
    if pa.types.is_time(t):
        return ('value', PER_SECOND.get(t.unit, 1), 1, False)
    if pa.types.is_boolean(t):
        return ('bool', 1, 1, False)
    if pa.types.is_integer(t) or pa.types.is_floating(t) or pa.types.is_decimal(t):
        return ('value', 1, 1, False)
    return None


def as_float(v, div):
    if v is None:
        return math.nan
    if isinstance(v, bool):
        return 1.0 if v else 0.0
    if isinstance(v, decimal.Decimal):
        return float(v)
    if isinstance(v, int):
        return v / div if div != 1 else float(v)
    return float(v) / div if div != 1 else float(v)


def raw_ints(col):
    t = col.type
    if pa.types.is_timestamp(t) or pa.types.is_time(t):
        return col.cast(pa.int64()).to_pylist()
    if pa.types.is_date32(t):
        return col.cast(pa.int32()).to_pylist()
    return col.to_pylist()


def origin_of(v0, div, mul, local):
    if mul != 1:
        secs_int, frac = v0 * mul, 0
    else:
        secs_int, frac = divmod(v0, div)
    if not local:
        return secs_int + frac / div
    naive = datetime.datetime(1970, 1, 1) + datetime.timedelta(seconds=secs_int)
    return naive.timestamp() + frac / div


def one(path):
    f = pq.ParquetFile(path)
    md = f.metadata
    table = f.read()
    phys = {f.schema.column(i).name: f.schema.column(i).physical_type for i in range(len(f.schema))}
    cols = []
    for field in table.schema:
        kind = classify(field, phys.get(field.name))
        if kind:
            cols.append((field.name, kind))
    xc = next((c for c in cols if c[1][0] == 'time'), None) or next((c for c in cols if c[1][0] == 'value' and TIME_NAMES.match(c[0])), None)
    others = [c for c in cols if c is not xc and c[1][0] != 'time']
    keep = None
    res = {'rows': md.num_rows, 'channels': {}}
    if xc:
        raw = raw_ints(table.column(xc[0]))
        keep = [r is not None for r in raw]
        kind, div, mul, local = xc[1]
        if kind == 'time':
            vals = [r for r in raw if r is not None]
            v0 = vals[0]
            res['x'] = b64([(r - v0) * mul if mul != 1 else (r - v0) / div for r in vals])
            res['origin'] = origin_of(v0, div, mul, local)
        else:
            res['x'] = b64([as_float(r, div) for r in raw if r is not None])
    else:
        res['x'] = b64(np.arange(md.num_rows, dtype=np.float64))
    for name, (kind, div, mul, local) in others:
        raw = raw_ints(table.column(name))
        vals = [as_float(r, div) for k, r in enumerate(raw) if keep is None or keep[k]]
        res['channels'][name] = {'kind': 'digital' if kind == 'bool' else 'analog', 'v': b64(vals)}
    return res


def dump(target, paths):
    out = {}
    for p in paths:
        try:
            out[os.path.basename(p)] = one(p)
        except Exception as e:  # noqa: BLE001
            out[os.path.basename(p)] = {'error': str(e)}
    with open(target, 'w') as f:
        json.dump(out, f)
    print(json.dumps({'ok': True, 'files': len(paths)}))


if sys.argv[1] == 'make':
    make(sys.argv[2])
else:
    dump(sys.argv[2], sys.argv[3:])
