/**
 * Lightweight scientific rich-text parser & renderer for Canvas 2D and SVG.
 * Supports subscripts (`V_{out}`, `f_0`), superscripts (`x^2`, `10^{-3}`),
 * and common LaTeX-style Greek/math tokens (`\mu`, `\Omega`, `\Delta`, `\pi`, `\pm`, etc.).
 */

export interface RichRun {
  text: string;
  script: 'normal' | 'sub' | 'sup';
}

const SYMBOL_MAP: Record<string, string> = {
  '\\mu': 'µ',
  '\\Omega': 'Ω',
  '\\omega': 'ω',
  '\\Delta': 'Δ',
  '\\delta': 'δ',
  '\\pi': 'π',
  '\\pm': '±',
  '\\alpha': 'α',
  '\\beta': 'β',
  '\\gamma': 'γ',
  '\\theta': 'θ',
  '\\sigma': 'σ',
  '\\tau': 'τ',
  '\\phi': 'φ',
  '\\deg': '°',
  '\\cdot': '·',
  '\\times': '×',
  '\\infty': '∞',
  '\\le': '≤',
  '\\ge': '≥',
};

const SYMBOL_RE = /\\(mu|Omega|omega|Delta|delta|pi|pm|alpha|beta|gamma|theta|sigma|tau|phi|deg|cdot|times|infty|le|ge)\b/g;

export function expandScientificSymbols(input: string): string {
  return input.replace(SYMBOL_RE, (m) => SYMBOL_MAP[m] ?? m);
}

export function parseScientificRichText(input: string): RichRun[] {
  const expanded = expandScientificSymbols(input);
  const runs: RichRun[] = [];
  let buf = '';
  let i = 0;

  const flushNormal = () => {
    if (buf) {
      runs.push({ text: buf, script: 'normal' });
      buf = '';
    }
  };

  while (i < expanded.length) {
    const ch = expanded[i];
    if ((ch === '_' || ch === '^') && i + 1 < expanded.length) {
      const script = ch === '_' ? 'sub' : 'sup';
      const next = expanded[i + 1];
      if (next === '{') {
        const close = expanded.indexOf('}', i + 2);
        if (close > i + 2) {
          flushNormal();
          runs.push({ text: expanded.slice(i + 2, close), script });
          i = close + 1;
          continue;
        }
      } else if (/[a-zA-Z0-9+-]/.test(next)) {
        const after = expanded[i + 2];
        const isSnakeCase = ch === '_' && after !== undefined && /[a-zA-Z0-9_]/.test(after);
        if (!isSnakeCase) {
          flushNormal();
          runs.push({ text: next, script });
          i += 2;
          continue;
        }
      }
    }
    buf += ch;
    i++;
  }
  flushNormal();
  return runs;
}

export function hasRichFormatting(input: string): boolean {
  return /\\[a-zA-Z]+|[_^]\{|[a-zA-Z0-9]\^[a-zA-Z0-9+-]|[a-zA-Z]_[0-9](?![a-zA-Z0-9_])/.test(input);
}

export function measureRichTextCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  baseFontSize: number,
  fontWeight: string,
  fontFamily: string
): number {
  const runs = parseScientificRichText(text);
  let total = 0;
  for (const run of runs) {
    const size = run.script === 'normal' ? baseFontSize : Math.max(7.5, baseFontSize * 0.72);
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    total += ctx.measureText(run.text).width;
  }
  return total;
}

export function drawRichTextCanvas(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  baseFontSize: number,
  fontWeight: string,
  fontFamily: string,
  align: 'left' | 'center' | 'right' = 'left'
): void {
  const runs = parseScientificRichText(text);
  const totalW = measureRichTextCanvas(ctx, text, baseFontSize, fontWeight, fontFamily);
  let curX = align === 'center' ? x - totalW / 2 : align === 'right' ? x - totalW : x;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';

  for (const run of runs) {
    const size = run.script === 'normal' ? baseFontSize : Math.max(7.5, baseFontSize * 0.72);
    const dy = run.script === 'sub' ? baseFontSize * 0.24 : run.script === 'sup' ? -baseFontSize * 0.34 : 0;
    ctx.font = `${fontWeight} ${size}px ${fontFamily}`;
    ctx.fillText(run.text, curX, y + dy);
    curX += ctx.measureText(run.text).width;
  }
  ctx.textAlign = prevAlign;
}

function escapeXml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderRichTextSvgInner(text: string, baseFontSize: number): string {
  const runs = parseScientificRichText(text);
  if (runs.length === 1 && runs[0].script === 'normal') return escapeXml(runs[0].text);
  const subSize = Math.max(7.5, baseFontSize * 0.72).toFixed(1);
  return runs
    .map((run) => {
      if (run.script === 'normal') return escapeXml(run.text);
      const shift = run.script === 'sub' ? 'sub' : 'super';
      return `<tspan baseline-shift="${shift}" font-size="${subSize}">${escapeXml(run.text)}</tspan>`;
    })
    .join('');
}
