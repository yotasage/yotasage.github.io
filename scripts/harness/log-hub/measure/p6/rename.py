"""P6, the Python receiver's side: the state file's atomic replace on Windows (Defender as it is).

What os.replace raises when another program reads the file, which Win32 errors those are, what a folder fsync does,
and what MoveFileExW with MOVEFILE_WRITE_THROUGH costs. Standard library only; writes only in a throwaway folder it
deletes: <repo>/.local/p6py-* and <os temp>/p6py-*.
Usage: python -I rename.py [--where repo,temp] [--seconds 20] [--json file.json]
"""
import ctypes
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..', '..', '..', '..'))
ARGS = sys.argv[1:]


def flag(name, default):
    return ARGS[ARGS.index(name) + 1] if name in ARGS else default


SECONDS = float(flag('--seconds', '20'))
BUDGET = 3.0  # seconds: wait 5 ms, doubling, at most 200 ms apart, at most this long in all
k32 = ctypes.WinDLL('kernel32', use_last_error=True)
k32.MoveFileExW.argtypes = [ctypes.c_wchar_p, ctypes.c_wchar_p, ctypes.c_uint32]
MOVEFILE_REPLACE_EXISTING, MOVEFILE_WRITE_THROUGH = 0x1, 0x8


def stats(a):
    if not a:
        return {'n': 0}
    s = sorted(a)
    q = lambda p: round(s[min(len(s) - 1, int(p * len(s)))], 3)
    return {'n': len(s), 'p50': q(0.5), 'p99': q(0.99) if len(s) >= 100 else None, 'max': round(s[-1], 3)}


def fmt(st):
    if not st['n']:
        return 'n 0'
    return f"n {st['n']}, p50 {st['p50']} ms" + (f", p99 {st['p99']} ms" if st['p99'] is not None else '') + f", max {st['max']} ms"


def err_key(e):
    return f"{type(e).__name__} errno={e.errno} winerror={getattr(e, 'winerror', None)}"


def write_tmp(path, body):
    with open(path, 'wb') as f:
        f.write(body)
        f.flush()
        os.fsync(f.fileno())


def move_ex(src, dst, flags):
    if not k32.MoveFileExW(src, dst, flags):
        raise ctypes.WinError(ctypes.get_last_error())


def replace_retry(src, dst, counts, mover=os.replace):
    start = time.perf_counter()
    i = 0
    while True:
        try:
            mover(src, dst)
            return i
        except OSError as e:
            k = err_key(e)
            counts[k] = counts.get(k, 0) + 1
            wait = min(0.2, 0.005 * 2 ** i)
            if time.perf_counter() - start + wait > BUDGET:
                counts['gaveUp'] = counts.get('gaveUp', 0) + 1
                return -1
            time.sleep(wait)
            i += 1


def renames(d, seconds, max_n, mover=os.replace):
    state, tmp = os.path.join(d, 'state.json'), os.path.join(d, 'state.json.tmp')
    if not os.path.exists(state):
        write_tmp(state, b'{}')
    t, counts, retried, last, n = [], {}, 0, None, 0
    end = time.perf_counter() + seconds
    while n < max_n and time.perf_counter() < end:
        body = os.urandom(1024)
        write_tmp(tmp, body)
        a = time.perf_counter()
        r = replace_retry(tmp, state, counts, mover)
        t.append((time.perf_counter() - a) * 1000)
        n += 1
        if r < 0:
            break
        if r > 0:
            retried += 1
        last = body
    with open(state, 'rb') as f:
        ok = last is not None and f.read() == last
    refused = sum(v for k, v in counts.items() if k != 'gaveUp')
    return {'renames': n, 'rename': stats(t), 'renamesRetried': retried, 'refusals': refused, 'errors': counts, 'contentOk': ok}


def reader(kind, path):
    if kind == 'python-poll':
        code = ("import sys\np=sys.argv[1]\nwhile True:\n try:\n  f=open(p,'rb');f.read(8192);f.close()\n except OSError:\n  pass\n")
        return subprocess.Popen([sys.executable, '-I', '-c', code, path], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    ps = (f"$p='{path}';$b=New-Object byte[] 8192;while($true){{try{{$f=[System.IO.File]::Open($p,'Open','Read','ReadWrite');"
          "[void]$f.Read($b,0,8192);$f.Close()}catch{}}")
    return subprocess.Popen(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', ps], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)


def stop(p):
    p.kill()
    subprocess.run(['taskkill', '/PID', str(p.pid), '/T', '/F'], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
    try:
        p.wait(10)
    except subprocess.TimeoutExpired:
        pass


def holder(d, hold_ms):
    state, tmp = os.path.join(d, 'state.json'), os.path.join(d, 'state.json.tmp')
    write_tmp(state, b'{}')
    ps = (f"$f=[System.IO.File]::Open('{state}','Open','Read','ReadWrite');[Console]::Out.WriteLine('held');"
          f"[Console]::Out.Flush();Start-Sleep -Milliseconds {hold_ms};$f.Close()")
    p = subprocess.Popen(['powershell.exe', '-NoProfile', '-NonInteractive', '-Command', ps], stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)
    p.stdout.readline()
    write_tmp(tmp, b'{"a":1}')
    counts = {}
    a = time.perf_counter()
    r = replace_retry(tmp, state, counts)
    waited = (time.perf_counter() - a) * 1000
    try:
        p.wait(hold_ms / 1000 + 10)
    except subprocess.TimeoutExpired:
        stop(p)
    later = replace_retry(tmp, state, {}) >= 0 if r < 0 else None
    return {'holdMs': hold_ms, 'waitedMs': round(waited, 1), 'retries': r, 'errors': counts, 'gaveUp': r < 0, 'laterRenameOk': later}


def dir_fsync(d):
    try:
        fd = os.open(d, os.O_RDONLY)
    except OSError as e:
        return 'open: ' + err_key(e)
    try:
        os.fsync(fd)
        return 'opened and fsynced'
    except OSError as e:
        return 'opened; fsync: ' + err_key(e)
    finally:
        os.close(fd)


out = {'python': sys.version.split()[0], 'places': {}}
print(f"P6 Python {out['python']}, {sys.platform}")
places = {'repo': os.path.join(ROOT, '.local'), 'temp': tempfile.gettempdir()}
for key in flag('--where', 'repo,temp').split(','):
    os.makedirs(places[key], exist_ok=True)
    d = tempfile.mkdtemp(prefix='p6py-', dir=places[key])
    R = out['places'][key] = {'dir': d}
    print(f"\n== {key}: {d}")
    procs = []
    try:
        R['dirFsync'] = dir_fsync(d)
        print(f"  directory fsync: {R['dirFsync']}")
        for name, mover in [('os.replace', os.replace),
                            ('MoveFileExW REPLACE_EXISTING', lambda s, t: move_ex(s, t, MOVEFILE_REPLACE_EXISTING)),
                            ('MoveFileExW REPLACE_EXISTING|WRITE_THROUGH', lambda s, t: move_ex(s, t, MOVEFILE_REPLACE_EXISTING | MOVEFILE_WRITE_THROUGH))]:
            r = renames(d, SECONDS / 2, 3000, mover)
            R[name] = r
            print(f"  alone, {name}: {fmt(r['rename'])}; refused tries {r['refusals']} {r['errors']}, content ok {r['contentOk']}")
        for kind in ['python-poll', 'ps-poll']:
            p = reader(kind, os.path.join(d, 'state.json'))
            procs.append(p)
            time.sleep(3 if kind == 'ps-poll' else 0.5)
            r = renames(d, SECONDS, 10000)
            stop(p)
            R[kind] = r
            print(f"  with reader {kind}, os.replace: {fmt(r['rename'])}\n      renames retried {r['renamesRetried']} of {r['renames']}, refused tries {r['refusals']} {r['errors']}, content ok {r['contentOk']}")
        for hold in (2000, 5000):
            h = holder(d, hold)
            R[f'holder{hold}'] = h
            print(f"  holder without FileShare.Delete {hold} ms, budget {BUDGET} s: waited {h['waitedMs']} ms, retries {h['retries']}, {h['errors']}, gave up {h['gaveUp']}"
                  + (f", next rename after release ok {h['laterRenameOk']}" if h['gaveUp'] else ''))
    finally:
        for p in procs:
            if p.poll() is None:
                stop(p)
        time.sleep(0.3)
        shutil.rmtree(d, ignore_errors=True)
        R['removed'] = not os.path.exists(d)
        print(f"  folder removed: {R['removed']}")
if '--json' in ARGS:
    with open(flag('--json', ''), 'w') as f:
        json.dump(out, f, indent=1)
