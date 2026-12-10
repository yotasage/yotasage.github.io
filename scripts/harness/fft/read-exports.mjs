// E2a (notes-E2-research.md §5): readers of the FFT tool's results files, for A-EXPORT (check-report.mjs). Each reads
// one format back by its own rules, not by searching for a substring: CSV by RFC 4180 (and the formula guard's `'`
// taken off by exactly the guard's rule), JSON by JSON.parse, LaTeX by its table rows and cells with the plotter's
// `texText` inverted (its table built by calling it per character) and `\textsubscript{}`, `\textsuperscript{}`, `\,`
// read back as the Unicode the page writes, Markdown by its table rows and list items with the backslash escapes and
// entities undone. Every reader gives the same canonical keys (index-based, 1-based), so one list of what the page
// shows is compared with every format:
//   dataset, signal, heading, caption, condition/<i>, metric/<i>/{label,value,unit,sub,convention},
//   harm/title, harm/<i>/{name,order,ideal,folded,zone,level,overlap}, spur/title, spur/none,
//   spur/<i>/{label,freq,bin,level}, checks/title, checks/none, check/<i>/{level,text,look};
//   Compare: cmp/title, cmp/head/<c> (c = 0 the dataset), cmp/<r>/<c>, cmp/<r>/window-id, cmp/<r>/check/<i>.
// `raw` holds the raw values CSV and JSON carry beside the shown strings (same keys).

import * as importedEscape from '../../../lib/plotter/escape.ts';
import { unwrap } from './lib.mjs';

const { texText } = unwrap(importedEscape);

// ------------------------------------------------------------------------------------------------------------ CSV

/** RFC 4180: rows of cells; quoted cells may hold the delimiter, doubled quotes and line breaks. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = '';
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') { cell += '"'; i++; } else q = false;
      } else cell += ch;
    } else if (ch === '"' && cell === '') q = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

const NUMERIC_RE = /^\s*[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?\s*$/;
/** The plotter's formula guard undone: a leading `'` before `= + - @ tab CR` on a cell that is not a number. */
export const unguard = (c) => (/^'[=+\-@\t\r]/.test(c) && !NUMERIC_RE.test(c.slice(1)) ? c.slice(1) : c);
const rawOf = (c) => (c === '' ? null : Number(c));

/** Counters giving each new id of a section its 1-based index in the order of first appearance. */
function indexer() {
  const seen = new Map();
  return (section, id) => {
    const k = `${section}\u0000${id}`;
    if (!seen.has(k)) seen.set(k, [...seen.keys()].filter((x) => x.startsWith(`${section}\u0000`)).length + 1);
    return seen.get(k);
  };
}

export function readResultsCsv(text) {
  const rows = parseCsv(text).map((r) => r.map(unguard));
  const head = rows.shift();
  const shown = new Map();
  const raw = new Map();
  const at = indexer();
  let checkN = 0;
  for (const cells of rows) {
    const [section, id, field, label, text, unit, value] = head.map((_, i) => cells[i] ?? '');
    if (section === 'record' && field === 'name') shown.set(id, text);
    else if (section === 'condition') shown.set(`condition/${id}`, text);
    else if (section === 'caption') shown.set('caption', text);
    else if (section === 'metric') {
      const k = `metric/${at('metric', id)}`;
      if (field === 'value') {
        shown.set(`${k}/label`, label).set(`${k}/value`, text).set(`${k}/unit`, unit);
        raw.set(`${k}/value`, rawOf(value));
      } else shown.set(`${k}/${field}`, text);
    } else if (section === 'harmonic' || section === 'product') {
      const k = `harm/${at('harm', id)}`;
      shown.set(`${k}/name`, label).set(`${k}/${field}`, text);
      raw.set(`${k}/${field}`, rawOf(value));
    } else if (section === 'spur') {
      const k = `spur/${id}`;
      shown.set(`${k}/label`, label).set(`${k}/${field}`, text);
      raw.set(`${k}/${field}`, rawOf(value));
    } else if (section === 'check') {
      if (field === 'text') checkN++;
      shown.set(`check/${checkN}/level`, label).set(`check/${checkN}/${field}`, text);
    }
  }
  return { shown, raw, head };
}

// ----------------------------------------------------------------------------------------------------------- JSON

export function readResultsJson(text) {
  const j = JSON.parse(text);
  const shown = new Map();
  const raw = new Map();
  shown.set('dataset', j.dataset).set('signal', j.signal).set('caption', j.caption);
  j.conditions.lines.forEach((l, i) => shown.set(`condition/${i + 1}`, l));
  j.metrics.rows.forEach((m, i) => {
    const k = `metric/${i + 1}`;
    shown.set(`${k}/label`, m.label).set(`${k}/value`, m.shown).set(`${k}/unit`, m.unit);
    if (m.sub !== undefined) shown.set(`${k}/sub`, m.sub);
    if (m.conventionText) shown.set(`${k}/convention`, m.conventionText);
    raw.set(`${k}/value`, m.value);
  });
  j.harmonics.rows.forEach((h, i) => {
    const k = `harm/${i + 1}`;
    shown.set(`${k}/name`, h.name.text);
    for (const [f, s] of [['order', h.orderText], ['ideal', h.ideal], ['folded', h.folded], ['zone', h.zone], ['level', h.level], ['overlap', h.overlap]]) {
      shown.set(`${k}/${f}`, s.text);
      raw.set(`${k}/${f}`, s.value);
    }
  });
  j.spurs.rows.forEach((s, i) => {
    const k = `spur/${i + 1}`;
    shown.set(`${k}/label`, s.label);
    for (const f of ['freq', 'bin', 'level']) { shown.set(`${k}/${f}`, s[f].text); raw.set(`${k}/${f}`, s[f].value); }
  });
  j.checks.rows.forEach((c, i) => {
    shown.set(`check/${i + 1}/level`, c.levelText).set(`check/${i + 1}/text`, c.text);
    if (c.look !== undefined) shown.set(`check/${i + 1}/look`, c.look);
  });
  return { shown, raw, json: j };
}

// ---------------------------------------------------------------------------------------------------------- LaTeX

/** texText's output → the character, longest first (the first character of a code point range wins: µ U+00B5 over
 *  μ U+03BC, Ω U+03A9 over Ω U+2126). */
const TEX_INV = (() => {
  const m = new Map();
  const ranges = [[0x20, 0x17f], [0x370, 0x3ff], [0x2000, 0x22ff]];
  for (const [a, b] of ranges) for (let c = a; c <= b; c++) {
    const ch = String.fromCodePoint(c);
    const o = texText(ch);
    if (o !== ch && o.startsWith('\\') && !m.has(o)) m.set(o, ch);
  }
  return [...m.entries()].sort((x, y) => y[0].length - x[0].length);
})();
const SUB = Object.fromEntries([...'0123456789+-=()aeoxhklmnpstij'].map((c, i) => [c, [...'₀₁₂₃₄₅₆₇₈₉₊₋₌₍₎ₐₑₒₓₕₖₗₘₙₚₛₜᵢⱼ'][i]]));
const SUP = Object.fromEntries([...'0123456789+-=()ni'].map((c, i) => [c, [...'⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻⁼⁽⁾ⁿⁱ'][i]]));

/** The text inside the brace group that opens at `s[open]` (`{`), and the index after its `}`. */
export function braced(s, open) {
  let depth = 0;
  for (let i = open; i < s.length; i++) {
    const ch = s[i];
    if (ch === '\\') { i++; continue; }
    if (ch === '{') depth++;
    else if (ch === '}' && --depth === 0) return [s.slice(open + 1, i), i + 1];
  }
  throw new Error(`unbalanced braces in ${s.slice(open, open + 60)}`);
}

/** TeX written by texRich back to the page's text. */
export function texDecode(s) {
  let out = '';
  for (let i = 0; i < s.length;) {
    if (s[i] !== '\\') { out += s[i++]; continue; }
    const m = /^\\text(sub|super)script\{/.exec(s.slice(i, i + 20));
    if (m) {
      const [inner, end] = braced(s, i + m[0].length - 1);
      const map = m[1] === 'sub' ? SUB : SUP;
      out += [...texDecode(inner)].map((c) => map[c] ?? `[${m[1]} ${c}]`).join('');
      i = end;
      continue;
    }
    if (s.startsWith('\\,', i)) { out += ' '; i += 2; continue; }
    const hit = TEX_INV.find(([k]) => s.startsWith(k, i));
    if (!hit) throw new Error(`unknown TeX at ${s.slice(i, i + 30)}`);
    out += hit[1];
    i += hit[0].length;
  }
  return out;
}

/** A tabular row line ("a & b \\") as its decoded cells. */
const texCells = (line) => line.replace(/\s*\\\\$/, '').split(/(?<!\\)&/).map((c) => texDecode(c.trim()));

/** A LaTeX file's tables (caption, head, rows of decoded cells), paragraphs (title, the lines after it) and items. */
export function parseLatex(text) {
  const lines = text.split('\n');
  const tables = [];
  const paragraphs = [];
  const items = [];
  let t = null;
  let stage = '';
  let para = null;
  for (const line of lines) {
    if (line.startsWith('\\caption{')) { t = { caption: texDecode(braced(line, 8)[0]), head: null, rows: [] }; tables.push(t); para = null; continue; }
    if (line === '\\toprule') { stage = 'head'; continue; }
    if (line === '\\midrule') { stage = 'body'; continue; }
    if (line === '\\bottomrule') { stage = ''; continue; }
    if (stage === 'head' && t) { t.head = texCells(line); continue; }
    if (stage === 'body' && t) { t.rows.push(texCells(line)); continue; }
    if (line.startsWith('\\paragraph{')) { para = { title: texDecode(braced(line, 10)[0]), lines: [] }; paragraphs.push(para); continue; }
    if (line.startsWith('\\item ')) {
      const [level, end] = braced(line, line.indexOf('{'));
      const rest = line.slice(end + 1);
      const at = rest.indexOf(' \\newline \\emph{');
      items.push(at < 0 ? { level: texDecode(level), text: texDecode(rest) } : { level: texDecode(level), text: texDecode(rest.slice(0, at)), look: texDecode(braced(rest, at + 15)[0]) });
      continue;
    }
    if (para && line && !line.startsWith('\\')) para.lines.push(texDecode(line));
  }
  return { tables, paragraphs, items };
}

const HARM_FIELDS = (two) => ['name', ...(two ? ['order'] : []), 'ideal', 'folded', 'zone', 'level', 'overlap'];

export function readResultsLatex(text) {
  const { tables, paragraphs, items } = parseLatex(text);
  const shown = new Map();
  for (const tb of tables) {
    const n = tb.head?.length ?? 0;
    if (n === 5) {
      shown.set('caption', tb.caption);
      tb.rows.forEach((c, i) => ['label', 'value', 'unit', 'sub', 'convention'].forEach((f, j) => (j < 3 || c[j] !== '') && shown.set(`metric/${i + 1}/${f}`, c[j])));
    } else if (n === 6 || n === 7) {
      shown.set('harm/title', tb.caption);
      tb.rows.forEach((c, i) => HARM_FIELDS(n === 7).forEach((f, j) => shown.set(`harm/${i + 1}/${f}`, c[j])));
    } else if (n === 4) {
      shown.set('spur/title', tb.caption);
      tb.rows.forEach((c, i) => ['label', 'freq', 'bin', 'level'].forEach((f, j) => shown.set(`spur/${i + 1}/${f}`, c[j])));
    }
  }
  const checks = paragraphs[paragraphs.length - 1];
  if (checks) {
    shown.set('checks/title', checks.title);
    if (checks.lines.length) shown.set('checks/none', checks.lines.join(' '));
  }
  if (paragraphs.length === 2) shown.set('spur/title', paragraphs[0].title).set('spur/none', paragraphs[0].lines.join(' '));
  items.forEach((it, i) => {
    shown.set(`check/${i + 1}/level`, it.level).set(`check/${i + 1}/text`, it.text);
    if (it.look !== undefined) shown.set(`check/${i + 1}/look`, it.look);
  });
  return { shown, raw: new Map() };
}

// ------------------------------------------------------------------------------------------------------- Markdown

const ENT = { '&lt;': '<', '&gt;': '>', '&quot;': '"', '&apos;': "'", '&amp;': '&' };
/** mdText undone: the backslash escapes, then the five entities. */
export const mdDecode = (s) => s.replace(/\\([\\`*_[\]|~])/g, '$1').replace(/&(lt|gt|quot|apos|amp);/g, (e) => ENT[e]);
/** A table line's decoded cells. */
const mdCells = (line) => line.replace(/^\| /, '').replace(/ \|$/, '').split(/(?<!\\)\|/).map((c) => mdDecode(c.trim()));

export function readResultsMarkdown(text) {
  const lines = text.split('\n');
  const shown = new Map();
  const sections = [{ title: null, lines: [] }];
  for (const l of lines) {
    if (l.startsWith('# ')) shown.set('heading', mdDecode(l.slice(2)));
    else if (l.startsWith('## ')) sections.push({ title: mdDecode(l.slice(3)), lines: [] });
    else sections[sections.length - 1].lines.push(l);
  }
  const table = (ls) => {
    const t = ls.filter((l) => l.startsWith('|'));
    return t.length >= 2 ? t.slice(2).map(mdCells) : [];
  };
  const bullets = (ls) => ls.filter((l) => l.startsWith('- ')).map((l) => l.slice(2));
  // The head: the signal line, then the figures of merit's table.
  const [top, cond, ...rest] = sections;
  const sig = /^\*\*(.+?)(?<!\\)\*\*: (.*?)(?: \(([^()]*)\))?$/.exec(bullets(top.lines)[0] ?? '');
  if (sig) shown.set('signal', mdDecode(sig[2]));
  table(top.lines).forEach((c, i) => ['label', 'value', 'unit', 'sub', 'convention'].forEach((f, j) => (j < 3 || c[j] !== '') && shown.set(`metric/${i + 1}/${f}`, c[j])));
  bullets(cond?.lines ?? []).forEach((b, i) => shown.set(`condition/${i + 1}`, mdDecode(b)));
  const checks = rest.pop();
  const spurs = rest.pop();
  const harm = rest.pop();
  if (harm) {
    shown.set('harm/title', harm.title);
    const rows = table(harm.lines);
    rows.forEach((c, i) => HARM_FIELDS(c.length === 7).forEach((f, j) => shown.set(`harm/${i + 1}/${f}`, c[j])));
  }
  if (spurs) {
    shown.set('spur/title', spurs.title);
    const rows = table(spurs.lines);
    rows.forEach((c, i) => ['label', 'freq', 'bin', 'level'].forEach((f, j) => shown.set(`spur/${i + 1}/${f}`, c[j])));
    if (!rows.length) shown.set('spur/none', mdDecode(spurs.lines.filter((l) => l.trim()).join(' ')));
  }
  if (checks) {
    shown.set('checks/title', checks.title);
    let n = 0;
    for (const l of checks.lines) {
      const m = /^- \*\*(.+?)(?<!\\)\*\* (.*)$/.exec(l);
      if (m) { n++; shown.set(`check/${n}/level`, mdDecode(m[1])).set(`check/${n}/text`, mdDecode(m[2])); }
      else if (/^ {2}\*.*\*$/.test(l)) shown.set(`check/${n}/look`, mdDecode(l.trim().slice(1, -1)));
      else if (l.trim() && n === 0) shown.set('checks/none', mdDecode(l));
    }
  }
  return { shown, raw: new Map() };
}

// -------------------------------------------------------------------------------------------------------- Compare

export function readCompareCsv(text) {
  const rows = parseCsv(text).map((r) => r.map(unguard));
  const head = rows.shift();
  const shown = new Map();
  const raw = new Map();
  const cols = (head.length - 2) / 2;
  shown.set('cmp/head/0', head[0]);
  for (let c = 0; c < cols; c++) shown.set(`cmp/head/${c + 1}`, head[1 + 2 * c]);
  rows.forEach((cells, r) => {
    shown.set(`cmp/${r + 1}/0`, cells[0]);
    for (let c = 0; c < cols; c++) {
      shown.set(`cmp/${r + 1}/${c + 1}`, cells[1 + 2 * c]);
      if (head[2 + 2 * c] === 'window:id') shown.set(`cmp/${r + 1}/window-id`, cells[2 + 2 * c]);
      else raw.set(`cmp/${r + 1}/${c + 1}`, rawOf(cells[2 + 2 * c]));
    }
    const list = cells[head.length - 1];
    (list ? list.split('\n') : []).forEach((l, i) => shown.set(`cmp/${r + 1}/check/${i + 1}`, l));
  });
  return { shown, raw };
}

export function readCompareLatex(text) {
  const { tables } = parseLatex(text);
  const shown = new Map();
  const tb = tables[0];
  if (tb) {
    shown.set('cmp/title', tb.caption);
    tb.head.forEach((h, c) => shown.set(`cmp/head/${c}`, h));
    tb.rows.forEach((cells, r) => cells.forEach((x, c) => shown.set(`cmp/${r + 1}/${c}`, x)));
  }
  return { shown, raw: new Map() };
}
