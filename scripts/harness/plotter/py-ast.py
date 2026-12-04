"""Parse a generated Python script without running it (security.md §7 X1). Prints one JSON line: whether it parses,
every string constant, and the names of every called function."""

import ast
import json
import sys

src = open(sys.argv[1], encoding='utf-8').read()
try:
    tree = ast.parse(src)
except SyntaxError as e:
    print(json.dumps({'ok': False, 'error': f'{e.msg} at line {e.lineno}'}))
    sys.exit(0)
strings = [n.value for n in ast.walk(tree) if isinstance(n, ast.Constant) and isinstance(n.value, str)]
calls = sorted({n.func.id for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Name)})
attrs = sorted({n.func.attr for n in ast.walk(tree) if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute)})
print(json.dumps({'ok': True, 'strings': strings, 'calls': calls, 'attrs': attrs}))
