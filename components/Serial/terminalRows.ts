// The terminal view's row painter (split from terminalView.ts in S6a, D267): the recycled row elements and what is
// written into them. A row is rewritten only when its model's key changes; text goes in only by `textContent`; colour
// rules (D129) split a row's spans; the "N lines hidden" bars of a filtered view (D128, D143) and the selection and
// find highlights (CSS Custom Highlight API ranges over the spans' text nodes, no DOM changes) are drawn over the rows
// as they stand, and so is the value of the capture the builder edits (V3a, D582: asked only for the drawn rows). What a
// visitor's pattern finds (that capture's, and a find's or a colour rule's that could run away) is found in a worker and
// drawn when it is there (BL854, BL856, BL858). TerminalView owns the pool, the models and the frame; this class owns the DOM a row holds.

import { newRuleSpans, type ColorRuleSet } from '../../lib/serial/page/colorRules';
import type { Marks } from '../../lib/logging/worker/lineTrial';
import type { LineMarks } from '../../lib/logging/worker/lineTrialClient';
import type { MarksTap } from '../../lib/logging/worker/patternMarks';
import type { SourceMirror } from '../../lib/serial/mirror';
import { ROW_CLEAR, ROW_TEXT, type RowModel, type StyleKeys } from '../../lib/serial/view/rows';
import type { TimeFormatter } from '../../lib/serial/view/time';
import css from '../../styles/SerialTerminal.module.css';
import sendCss from '../../styles/SerialSend.module.css';
import selCss from '../../styles/SerialSelect.module.css';

export interface TermWords {
  cleared: string;
  gap: (ms: number) => string;
  newLines: (n: number) => string;
  /** S5b: the "N lines hidden" bar above a row a filter left a gap before. */
  hidden?: (n: number) => string;
  /** S5c1: the bar's tooltip ("Show these lines"). */
  showHidden?: string;
}

interface SpanEl extends HTMLSpanElement {
  c?: string;
  s?: string;
}

export interface RowEl {
  el: HTMLDivElement;
  t: HTMLSpanElement;
  d: HTMLSpanElement;
  x: HTMLSpanElement;
  spans: SpanEl[];
  used: number;
  /** Span starts (UTF-16 columns) as drawn, for the highlight ranges. */
  starts: number[];
  key: string;
  line: number;
  seol: boolean;
  /** Lines a filter hides just above this row (S5b), as drawn. */
  hid: number;
  /** The bar's button (S5c1: a click shows those lines), made on first use. */
  hb: HTMLButtonElement | null;
  /** S6d1: visual rows the element is tall (a wrapped line, a bar row), as drawn. */
  k: number;
  /** BL858: the patterns' matches its colours were drawn with, and whether they were not this text's (still to come). */
  hits: Marks;
  bare: boolean;
}

const HL = typeof CSS !== 'undefined' && 'highlights' in CSS && typeof Highlight === 'function';
/** The highlights' names as the built CSS module names them: its idents are hashed as its class names are
 * (`.rows ::highlight(serial-find)` becomes `<hash>_serial-find` where `.rows` is `<hash>_rows`), so a bare name would
 * draw nothing (V3a, D589: found with the capture marks; selection and find were unstyled in the built page). */
const HP = css.rows && css.rows.endsWith('rows') ? css.rows.slice(0, -4) : '';
const SEL = `${HP}serial-sel`, FIND = `${HP}serial-find`, CUR = `${HP}serial-cur`, CAP = `${HP}serial-cap`;
const PARTIAL_KEY = 'o';

export class RowPainter {
  words: TermWords = { cleared: 'screen cleared', gap: () => '', newLines: (n) => `${n} new lines ↓` };
  /** Colour rules (S5b, D129), or null. */
  rules: ColorRuleSet | null = null;
  /** The widest time drawn, in characters (the time column's width, `--se-tw`). */
  tw = 0;
  /** V3a (D582): the edited capture's value spans of the drawn lines; null: no capture marks. */
  marks: LineMarks | null = null;
  /** The matches of a find, and of the colour rules, whose patterns are searched in a worker; null: none are. */
  found: LineMarks | null = null;
  coloured: MarksTap | null = null;
  private readonly rowCls = new Map<string, string>();
  private styleCls: string[] = [];
  private readonly rspans = newRuleSpans();
  private hlWas = false;
  private capWas = false;

  constructor(
    private readonly rowsEl: HTMLElement,
    private readonly viewport: HTMLElement,
    private readonly stats: { rewritten: number },
  ) {}

  dispose(): void {
    if (HL) for (const n of [SEL, FIND, CUR, CAP]) CSS.highlights.delete(n);
  }

  /** Something a worker finds is drawn over the rows. */
  get asks(): boolean {
    return this.marks !== null || this.found !== null || this.coloured !== null;
  }

  /** BL854: asks for the marks of the rows to be drawn that are not known yet; whether they are worth waiting for (not
   * for the last row alone, the open line, whose text changes as it comes). */
  askMarks(models: RowModel[], n: number): boolean {
    const a = this.ask(this.marks, models, n), b = this.ask(this.found, models, n), c = this.ask(this.coloured, models, n);
    return a || b || c;
  }

  private ask(mk: LineMarks | null, models: RowModel[], n: number): boolean {
    if (!mk) return false;
    const ask: string[] = [];
    let wait = false;
    for (let i = 0; i < n; i++) {
      const md = models[i];
      // (a find marks nothing in the open line)
      if (md.kind !== ROW_TEXT || (mk === this.found && md.cls === 'open') || mk.at(md.text) !== undefined) continue;
      ask.push(md.text);
      if (i < n - 1) wait = true;
    }
    if (ask.length > 0) mk.want(ask);
    return wait;
  }

  /** A row drawn before its patterns' matches came is drawn again with them. */
  late(r: RowEl, md: RowModel): boolean {
    return r.bare && this.coloured !== null && this.coloured.at(md.text) !== undefined;
  }

  /** The matches to colour a row with: its own; until they come those before the rules changed, or the same line's a
   * moment ago (the open line, which grows), so nothing blinks. */
  private hitsOf(r: RowEl, md: RowModel): Marks {
    const mk = this.coloured;
    if (!mk) {
      r.bare = false;
      return (r.hits = null);
    }
    const now = mk.at(md.text);
    r.bare = now === undefined;
    return (r.hits = now !== undefined ? now : mk.was(md.text) ?? (r.line === md.line ? r.hits : null));
  }

  /** The source's styles changed (a new style table): span classes are looked up again. */
  newStyles(): void {
    this.styleCls = [];
  }

  /** The time column starts narrow again (a new time style). */
  resetTimeWidth(): void {
    this.tw = 0;
    this.viewport.style.setProperty('--se-tw', '0');
  }

  newRow(): RowEl {
    const el = document.createElement('div');
    const t = document.createElement('span');
    const d = document.createElement('span');
    const x = document.createElement('span');
    t.className = css.t;
    d.className = css.d;
    x.className = css.x;
    el.append(t, d, x);
    el.className = css.row;
    this.rowsEl.appendChild(el);
    return { el, t, d, x, spans: [], used: 0, starts: [], key: '', line: -1, seol: false, hid: 0, hb: null, k: 1, hits: null, bare: false };
  }

  /** The open line (no line end yet, e.g. a prompt) as the last row. */
  partialRow(md: RowModel, m: SourceMirror, fmt: TimeFormatter | null, look: string): void {
    const pr = m.partial!;
    md.kind = ROW_TEXT;
    md.text = pr.text;
    md.flags = pr.flags;
    md.dir = '';
    md.cls = 'open';
    md.time = fmt && fmt.form === 'absolute' ? fmt.absolute(pr.time) : '';
    md.spans = 0;
    const len = pr.text.length, at = pr.runAt, sty = pr.runStyle;
    const push = (a: number, b: number, s: number) => {
      const k = md.spans;
      if (k >= md.spanStart.length) return;
      md.spanStart[k] = a;
      md.spanEnd[k] = b;
      md.spanStyle[k] = s;
      md.spans = k + 1;
    };
    if (len > 0) {
      if (at.length === 0) push(0, len, 0);
      else {
        if (at[0] > 0) push(0, Math.min(at[0], len), 0);
        for (let i = 0; i < at.length && at[i] < len; i++) push(at[i], i + 1 < at.length ? Math.min(at[i + 1], len) : len, sty[i]);
      }
    }
    md.matches = 0;
    md.selStart = -1;
    md.selEol = false;
    md.key = `${PARTIAL_KEY}${md.line}|${pr.text}|${md.time}|${look}`;
  }

  private rowClass(tokens: string): string {
    let c = this.rowCls.get(tokens);
    if (c === undefined) {
      c = css.row;
      if (tokens) for (const t of tokens.split(' ')) if (css[`r_${t}`]) c += ` ${css[`r_${t}`]}`;
      this.rowCls.set(tokens, c);
    }
    return c;
  }

  private spanClass(keys: StyleKeys, id: number): string {
    let c = this.styleCls[id];
    if (c === undefined) {
      const k = keys.get(id);
      c = '';
      if (k.cls) for (const t of k.cls.split(' ')) if (css[`s_${t}`]) c += c ? ` ${css[`s_${t}`]}` : css[`s_${t}`];
      this.styleCls[id] = c;
    }
    return c;
  }

  write(r: RowEl, md: RowModel, keys: StyleKeys): void {
    this.stats.rewritten++;
    const hits = md.kind === ROW_TEXT ? this.hitsOf(r, md) : null;
    r.key = md.key;
    r.line = md.line;
    r.seol = false;
    r.el.className = this.rowClass(md.cls);
    r.hid = -1;
    if (r.t.textContent !== md.time) r.t.textContent = md.time;
    if (md.time.length > this.tw) {
      this.tw = md.time.length;
      this.viewport.style.setProperty('--se-tw', `${this.tw}ch`);
    }
    if (r.d.textContent !== md.dir) r.d.textContent = md.dir;
    if (md.cls.includes('gap')) r.el.dataset.gap = this.words.gap(md.gapMs);
    else if (r.el.dataset.gap !== undefined) delete r.el.dataset.gap;
    let k = 0;
    if (md.kind === ROW_CLEAR) {
      k = 1;
      this.span(r, 0, '', '', this.words.cleared);
      r.starts[0] = 0;
    } else if (md.kind === ROW_TEXT) {
      const text = md.text;
      // Colour rules (D129) split the row's spans; a rule's colour replaces the device's for its target.
      const set = this.rules, rs = set ? set.apply(text, md, this.rspans, hits) : null;
      const sp = rs ?? md;
      k = sp.spans;
      for (let i = 0; i < k; i++) {
        const id = sp.spanStyle[i];
        const kk = id === 0 ? null : keys.get(id);
        let fg = kk?.fg ?? '', bg = kk?.bg ?? '';
        if (rs) {
          if (rs.fg[i]) fg = set!.colours[rs.fg[i] - 1];
          if (rs.bg[i]) bg = set!.colours[rs.bg[i] - 1];
        }
        const inline = fg || bg ? `${fg ? `color:${fg};` : ''}${bg ? `background:${bg};` : ''}` : '';
        this.span(r, i, id === 0 ? '' : this.spanClass(keys, id), inline, text.slice(sp.spanStart[i], sp.spanEnd[i]));
        r.starts[i] = sp.spanStart[i];
      }
    }
    for (let i = k; i < r.used; i++) r.spans[i].remove();
    r.used = k;
    r.starts.length = k;
  }

  private span(r: RowEl, i: number, cls: string, style: string, text: string): void {
    let s = r.spans[i];
    if (!s) {
      s = document.createElement('span') as SpanEl;
      s.c = '';
      s.s = '';
      r.spans[i] = s;
    }
    if (i >= r.used) r.x.appendChild(s);
    if (s.c !== cls) {
      s.className = cls;
      s.c = cls;
    }
    if (s.s !== style) {
      s.style.cssText = style;
      s.s = style;
    }
    s.textContent = text;
  }

  /**
   * The "N lines hidden" bars of a filtered view (D128): a hairline with its count above a row after hidden lines, the
   * count a button that shows them (D143; not the bar above the list's first line, which may still grow upward).
   * `lineOf` is the filter's row → line (none without a filter), `top` true when the first drawn row is the list's
   * first, `prev` the line before the first drawn row.
   */
  hiddenBars(pool: RowEl[], models: RowModel[], n: number, lineOf: ((row: number) => number) | undefined, top: boolean, prev: number, end: number): void {
    for (let i = 0; i < n; i++) {
      const r = pool[i], line = models[i].line;
      const h = lineOf && line < end ? Math.max(0, line - prev - 1) : 0;
      // a bar is opened only between two shown lines (a list grows at its ends)
      const shut = i === 0 && top;
      prev = line;
      const v = h > 0 && shut ? -h - 1 : h;
      if (v === r.hid) continue;
      r.hid = v;
      r.el.classList.toggle(sendCss.hid, h > 0);
      let b = r.hb;
      if (h > 0) {
        if (!b) {
          b = r.hb = document.createElement('button');
          b.type = 'button';
          b.className = selCss.hidBtn;
          b.dataset.hidbtn = '';
          b.tabIndex = -1;
        }
        if (!b.isConnected) r.el.appendChild(b);
        b.textContent = r.el.dataset.hid = this.words.hidden ? this.words.hidden(h) : String(h);
        b.disabled = shut;
        b.title = shut ? '' : this.words.showHidden ?? '';
      } else {
        if (b?.isConnected) b.remove();
        delete r.el.dataset.hid;
      }
    }
  }

  /** Selection and find as highlight ranges over the drawn rows' text nodes; `current` is the line find stepped to. */
  highlights(pool: RowEl[], models: RowModel[], n: number, current: number): void {
    if (!HL) return;
    const sel: Range[] = [], fnd: Range[] = [], cur: Range[] = [], cap: Range[] = [];
    const mk = this.marks, fm = this.found;
    const seolCls = css.r_seol;
    for (let i = 0; i < n; i++) {
      const md = models[i], r = pool[i];
      if (r.seol !== md.selEol && md.kind === ROW_TEXT) {
        r.seol = md.selEol;
        r.el.classList.toggle(seolCls, md.selEol);
      }
      if (md.kind !== ROW_TEXT || r.used === 0) continue;
      if (md.selStart >= 0 && md.selEnd > md.selStart) sel.push(range(r, md.selStart, md.selEnd));
      for (let j = 0; j < md.matches; j++) (md.line === current ? cur : fnd).push(range(r, md.match[2 * j], md.match[2 * j + 1]));
      if (fm && md.cls !== 'open') {
        const at = fm.at(md.text) ?? fm.was(md.text);
        if (at) for (let j = 0; j + 2 < at.length; j += 3) (md.line === current ? cur : fnd).push(range(r, at[j + 1], at[j + 2]));
      }
      if (mk) {
        const now = mk.at(md.text), at = now === undefined ? mk.was(md.text) : now;
        if (at) for (let j = 0; j + 1 < at.length; j += 2) cap.push(range(r, at[j], at[j + 1]));
      }
    }
    const any = sel.length + fnd.length + cur.length + cap.length > 0;
    if (!any && !this.hlWas) return;
    this.hlWas = any;
    // W1 (R33, D650): the selection paints over find, the current match and the capture marks (equal priorities paint
    // in the registry's order, where the selection came first)
    const hs = new Highlight(...sel);
    hs.priority = 1;
    CSS.highlights.set(SEL, hs);
    CSS.highlights.set(FIND, new Highlight(...fnd));
    CSS.highlights.set(CUR, new Highlight(...cur));
    // the capture marks' highlight only while there are marks or were (no new registry entry a frame otherwise)
    if (cap.length > 0 || this.capWas) CSS.highlights.set(CAP, new Highlight(...cap));
    this.capWas = cap.length > 0;
  }
}

function range(r: RowEl, a: number, b: number): Range {
  const rg = new Range();
  const [na, oa] = at(r, a);
  const [nb, ob] = at(r, b);
  rg.setStart(na, oa);
  rg.setEnd(nb, ob);
  return rg;
}

/** The text node and offset of UTF-16 column c in a drawn row. */
function at(r: RowEl, c: number): [Node, number] {
  let i = r.used - 1;
  while (i > 0 && r.starts[i] > c) i--;
  const node = r.spans[i].firstChild ?? r.spans[i];
  const len = node.nodeType === 3 ? (node as Text).length : 0;
  return [node, Math.max(0, Math.min(len, c - r.starts[i]))];
}
