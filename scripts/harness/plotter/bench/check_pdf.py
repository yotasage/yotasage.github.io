# Checks a T2 figure (research.md §6): page width 3.5 in, every text 8 pt (IEEE's minimum; one title line at the top
# of the page may be larger, none smaller), x axis labelled with ms, y axis with V.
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
small = sorted({round(s['size'], 2) for s in spans if s['size'] < 7.75})
if small: problems.append(f'text at {", ".join(f"{v:g}" for v in small)} pt, below 8 pt')
# Larger than 8 pt: only a title, the spans of one line in the top fifth of the page.
large = [s for s in spans if s['size'] > 8.25]
if len({round(s['bbox'][1]) for s in large}) > 1 or any(s['bbox'][3] > page.rect.height / 5 for s in large):
    problems.append(f'text at {", ".join(sorted({f"{s["size"]:.2f}" for s in large}))} pt besides a title')
if not x_label: problems.append('no x label with (ms) or [ms]')
if not y_label: problems.append('no y label with (V) or [V]')
print(json.dumps({'ok': not problems, 'pages': len(doc), 'width_in': round(width_in, 3), 'height_in': round(page.rect.height / 72, 3),
                  'sizes': sizes, 'labels': x_label[:1] + y_label[:1], 'problems': problems}, ensure_ascii=False))
