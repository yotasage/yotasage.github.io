# Checks a T2 figure (research.md §6): page width 3.5 in, every text 8 pt, x axis labelled with ms, y axis with V.
# Run: py -3.14 check_pdf.py <file.pdf>; prints one JSON line: {ok, width_in, sizes, labels, problems}.
# Uses PyMuPDF (fitz), which reads the text with its size as drawn, whatever wrote the PDF.
import json, re, sys
import pymupdf as fitz

doc = fitz.open(sys.argv[1])
page = doc[0]
spans = [s for b in page.get_text('dict')['blocks'] for l in b.get('lines', []) for s in l['spans'] if s['text'].strip()]
sizes = sorted({round(s['size'], 2) for s in spans})
texts = [s['text'].strip() for s in spans]
width_in = page.rect.width / 72
x_label = [t for t in texts if re.search(r'[\(\[]\s*ms\s*[\)\]]', t)]
y_label = [t for t in texts if re.search(r'[\(\[]\s*V\s*[\)\]]', t)]
problems = []
if abs(width_in - 3.5) > 0.01: problems.append(f'page {width_in:.3f} in wide, not 3.5 in')
off = sorted({sz for sz in sizes if abs(sz - 8) > 0.25})
if off: problems.append(f'text at {", ".join(f"{s:g}" for s in off)} pt, not 8 pt')
if not x_label: problems.append('no x label with (ms) or [ms]')
if not y_label: problems.append('no y label with (V) or [V]')
print(json.dumps({'ok': not problems, 'pages': len(doc), 'width_in': round(width_in, 3), 'height_in': round(page.rect.height / 72, 3),
                  'sizes': sizes, 'labels': x_label[:1] + y_label[:1], 'problems': problems}, ensure_ascii=False))
