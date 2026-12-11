# Checks a T1 figure (research.md §6): a page 3.5 in wide (an IEEE single column), no text below 8 pt (a title line
# at the top may be larger), and the harmonics H2-H6 marked (a text "H2".."H6" each, alone or with its frequency and
# level in brackets, as the FFT tool's markers since U3).
# Run: python -E -P check_pdf.py <file.pdf>; prints one JSON line: {ok, width_in, height_in, sizes, marks, problems}.
import json, re, sys
import pymupdf as fitz

doc = fitz.open(sys.argv[1])
page = doc[0]
spans = [s for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans'] if s['text'].strip()]
texts = {s['text'].strip() for s in spans}
width_in = page.rect.width / 72
problems = []
if abs(width_in - 3.5) > 0.01: problems.append(f'page {width_in:.2f} in wide, not 3.5 in')
small = sorted({round(s['size'], 2) for s in spans if s['size'] < 7.75})
if small: problems.append(f'text at {", ".join(f"{v:g}" for v in small)} pt, below 8 pt')
marks = [h for h in range(2, 7) if any(re.fullmatch(rf'H{h}(\s*\(.*\))?', t) for t in texts)]  # "H2", or "H2 (305.6 kHz, -85.26 dBFS)" (U3)
if len(marks) < 5: problems.append(f'harmonics marked: {", ".join(f"H{h}" for h in marks) or "none"} of H2-H6')
print(json.dumps({'ok': not problems, 'width_in': round(width_in, 3), 'height_in': round(page.rect.height / 72, 3),
                  'sizes': sorted({round(s['size'], 2) for s in spans}), 'marks': marks, 'problems': problems}, ensure_ascii=False))
