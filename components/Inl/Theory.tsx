/**
 * L14a: the INL & DNL analyser's theory: seven topics (theoryTopics.ts) in plain sentences (lib/ui/i18n/inlTheory.ts,
 * inlTheory2.ts), the equations by KatexSpan, the citations by the page's Bibliography (IEEE style, numbered by first
 * citation) with the clause, section or equation each was read for (docs/inl-dnl/research.md, claims.md), and the
 * reference list at the end. V1d (D33): the content of the Theory panel. P3 (D49): the content of the Theory tab
 * (TheoryTab.tsx, which loads this file as the part `theory` when the tab first opens): the contents list (sticky on the
 * left at 1024 px and up, the topic in view marked; a row of chips above the text below that), one text column of at
 * most 760 px with the frame's head (Back, the title) at its top, the topics open, the references at the end. The
 * frame says which topic to show; this file opens it, scrolls the view to it and focuses its heading. T2 (phase 9,
 * D67, D70): figures as blocks `{ fig: id }` (components/Inl/theoryFig/, numbered in reading order by `figNumbers`);
 * `{fig:<id>}` in a paragraph's words becomes a link "Figure n" that moves the view to the figure and focuses it,
 * opening a folded topic first. T4: each figure through theoryFig/LazyFig.tsx (its chunk loaded a screen ahead, a
 * placeholder of its final size meanwhile); a link to a figure loads it at once and holds its place while it arrives.
 */
import React, { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import type { BibEntry } from '../../lib/bibtex';
import { useI18n } from '../../lib/ui/i18n';
// V6d (B-JS): the theory's words load with it (the title and topic names are in inlRail.ts, shown before).
import '../../lib/ui/i18nRegister/inlTheory';
import css from '../../styles/InlTheory.module.css';
import { FIG_REF, figDomId, figNumbers } from '../../lib/inl/theory/figures';
import Bibliography from '../Bibliography';
import KatexSpan from '../KatexSpan';
import { FIG_DRAWN } from './theoryFig/figViews';
import { LazyFig, requestFig } from './theoryFig/LazyFig';
import { THEORY_ID, THEORY_TOPICS, partId, theoryHref, theoryId, type TheoryTopic } from './theoryTopics';
import TheoryParts from './theoryParts';

const REFS_ID = `${THEORY_ID}-refs`;
/** A link useTheoryTab.ts handles (the tab, its top, a topic); kept here so this chunk does not share that module. */
const toTab = (hash: string) => hash === '#theory' || hash === `#${THEORY_ID}` || THEORY_TOPICS.some((id) => hash === theoryHref(id));

/** Where in a source a claim was read: a clause of a standard, a section of a note, equation numbers. */
type Loc = { cl?: string; sec?: string; eq?: string };
type Cite = readonly [key: string, loc?: Loc];
/** A paragraph by its word key, then its citations; a display equation; or a figure (lib/inl/theory/figures.ts). */
type Block = { p: string; cites?: readonly Cite[] } | { eq: string } | { fig: string };

const S1 = 'IEEE1241v2010';
const S2 = 'IEEE1658';
const S3 = 'TISLAA013';
const S4 = 'Doernberg1984';
const S5 = 'Zieba2010';

const BLOCKS: Record<TheoryTopic, readonly Block[]> = {
  lines: [
    { p: 'lines.p1', cites: [[S1]] },
    { fig: 'dacAdc' },
    { p: 'lines.p2', cites: [[S1, { cl: '7.4' }], [S3, { sec: '3.4' }]] },
    { eq: String.raw`Q_\mathrm{T} = \frac{V[M-1] - V[0]}{M-1}, \qquad L_\mathrm{T}[k] = V[0] + k\,Q_\mathrm{T}` },
    { eq: String.raw`\min_{a,\,b} \sum_k \bigl(V[k] - a - b\,k\bigr)^2, \qquad Q_\mathrm{I} = b` },
    { p: 'lines.p3', cites: [[S1, { cl: '8.2', eq: '40, 43' }], [S3, { sec: '3.3, 3.4' }]] },
    { eq: String.raw`\mathrm{DNL}[k] = \frac{V[k] - V[k-1]}{Q} - 1, \qquad \mathrm{INL}[k] = \frac{V[k] - L[k]}{Q}` },
    { eq: String.raw`\mathrm{INL}_\mathrm{T}[k] = \sum_{j=1}^{k} \mathrm{DNL}[j]` },
    { fig: 'anatomy' },
    { fig: 'lines' },
    { p: 'lines.p4', cites: [[S1, { cl: '8.2', eq: '39, 45' }]] },
    { eq: String.raw`\mathrm{DNL}_\mathrm{RMS} = \sqrt{\frac{1}{2^N - 2} \sum_{k=1}^{2^N - 2} \mathrm{DNL}[k]^2}` },
    { fig: 'sum' },
    { p: 'lines.p5', cites: [[S3, { sec: '3.1, 3.2' }]] },
    { fig: 'offsetGain' },
    { p: 'lines.p6', cites: [[S3, { sec: '3.3' }], [S1, { cl: '8.6' }]] },
    { fig: 'nonMono' },
    { p: 'lines.p7', cites: [[S2]] },
  ],
  pooling: [
    { p: 'pooling.p1' },
    { fig: 'visits' },
    { p: 'pooling.p2', cites: [[S5, { eq: '10, 12' }]] },
    { eq: String.raw`\sigma^2(\bar x) = \frac{\sigma^2}{n_\mathrm{eff}}, \qquad n_\mathrm{eff} = \frac{n}{1 + 2 \sum_{k=1}^{n-1} \left(1 - \frac{k}{n}\right) \rho_k}` },
    { p: 'pooling.p3' },
    { eq: String.raw`\mathrm{SE} = \frac{s_B}{\sqrt{m}}, \qquad b = \bigl\lceil \sqrt{n}\, \bigr\rceil, \quad m = \lfloor n / b \rfloor` },
    { fig: 'blocks' },
    { p: 'pooling.p4' },
    { fig: 'runTerm' },
  ],
  runs: [
    { p: 'runs.p1' },
    { p: 'runs.p2' },
    { fig: 'normalise' },
    { p: 'runs.p3' },
    { eq: String.raw`V(k, t) = L[k] + o(t) + g(t)\,(k - k_0)` },
    // K20b (BL475): the drift model's figure.
    { fig: 'drift' },
    { p: 'runs.p4' },
    { fig: 'topBit' },
  ],
  bits: [
    { p: 'bits.p1' },
    { eq: String.raw`V(k) = V_0 + \sum_{i=0}^{N-1} b_i(k)\, w_i + r(k)` },
    { fig: 'weights' },
    { p: 'bits.p2' },
    { eq: String.raw`\mathrm{DNL}\bigl[2^j\bigr] = \frac{w_j - \sum_{i<j} w_i}{Q} - 1` },
    { fig: 'carry' },
    { p: 'bits.p3' },
  ],
  allan: [
    { p: 'allan.p1' },
    { eq: String.raw`\sigma^2(\tau) = \frac{1}{2\,(N - 2m + 1)} \sum_{j=0}^{N-2m} \bigl(\bar y_{j+m} - \bar y_j\bigr)^2, \qquad \tau = m\,\tau_0` },
    { p: 'allan.p2', cites: [[S5]] },
    { eq: String.raw`r_B(m) = \frac{\mathrm{SE}(m)}{\sigma / \sqrt{N}}` },
    { fig: 'allan' },
    { p: 'allan.p3' },
    { p: 'allan.p4' },
    { fig: 'resolution' },
  ],
  adc: [
    { p: 'adc.p1', cites: [[S4], [S1, { cl: '6.3' }]] },
    { p: 'adc.p2', cites: [[S1, { eq: '20' }], [S4, { eq: '2.1' }]] },
    { eq: String.raw`H_\mathrm{ideal} = \frac{S - H[0] - H[2^N - 1]}{2^N - 2}, \qquad \mathrm{DNL}[k] = \frac{H[k]}{H_\mathrm{ideal}} - 1` },
    { eq: String.raw`T[k] = C + A\,H_c[k-1], \qquad H_c[j] = \sum_{i=0}^{j} H[i]` },
    { fig: 'ramp' },
    { p: 'adc.p3', cites: [[S1, { cl: '6.4', eq: '27' }]] },
    { eq: String.raw`T[k] = C - A \cos\!\left(\frac{\pi\, H_c[k-1]}{S}\right)` },
    { fig: 'sine' },
    { p: 'adc.p4' },
    { p: 'adc.p5', cites: [[S1, { eq: '44' }], [S4, { eq: '2.8' }]] },
    { eq: String.raw`N_t = \frac{\pi\, 2^{N-1} Z_{\alpha/2}^2}{\beta^2}` },
    { p: 'adc.p6' },
    { fig: 'stepped' },
  ],
  fullscale: [
    { p: 'fullscale.p1' },
    { eq: String.raw`Q_0 = \operatorname{median}_i \bigl(V[2i+1] - V[2i]\bigr), \qquad \mathrm{FS} = 2^N Q_0` },
    { p: 'fullscale.p2' },
    { fig: 'bit0' },
    { p: 'fullscale.p3' },
    { p: 'fullscale.p4' },
    { p: 'fullscale.p5', cites: [[S1], [S3]] },
    { eq: String.raw`Q = \frac{\mathrm{FSR}}{2^N} \;\;\text{(IEEE 1241)}, \qquad Q = \frac{\mathrm{FSR}}{2^N - 1} \;\;\text{(TI)}` },
    { fig: 'lsbDef' },
  ],
};

/** The figures' numbers in reading order (only figures with a view are placed). */
const FIG_NO = figNumbers(THEORY_TOPICS.map((id) => BLOCKS[id].filter((b) => !('fig' in b) || FIG_DRAWN.has(b.fig))));
const PLACED = [...FIG_NO.keys()];

/** K20 (BL477, BL482): how many of the theory's figures are drawn, and whether any failed to load. */
function drawnFigs(root: HTMLElement | null): { done: number; all: number; failed: boolean } {
  const figs = root ? [...root.querySelectorAll<HTMLElement>('figure[data-no]')] : [];
  return { done: figs.filter((f) => f.dataset.fig).length, all: figs.length, failed: !!root?.querySelector('[data-testid=inl-fig-wait][role=alert]') };
}

/** K20 (BL477): the theme printed is the light one; returns how to put the shown one back. */
function lightForPrint(): () => void {
  const html = document.documentElement;
  const was = html.dataset.dsTheme;
  if (was === 'light') return () => {};
  html.dataset.dsTheme = 'light';
  return () => {
    if (html.dataset.dsTheme !== 'light') return;
    if (was === undefined) delete html.dataset.dsTheme;
    else html.dataset.dsTheme = was;
  };
}

export interface TheoryProps {
  references: BibEntry[];
  /** The topic the tab was opened at (null: the top), and the opening's count (the same topic again scrolls again). */
  at: TheoryTopic | null;
  /** K20 (BL421): a Results figure's own paragraph in that topic (theoryParts.tsx), or null for the topic's heading. */
  part?: string | null;
  seq: number;
  /** Whether the opening moves the focus to the topic's heading (not when the tabs switch). */
  focus: boolean;
  /** The frame's head (Back and the title), at the top of the text column. */
  head: React.ReactNode;
}

/** Scrolls the view (not the page) so the element's top is at the view's top. */
function scrollBodyTo(el: HTMLElement | null, body: HTMLElement | null) {
  if (!el || !body) return;
  body.scrollTop += el.getBoundingClientRect().top - body.getBoundingClientRect().top - 8;
}

/** T4: after a link moved the view to `el`, keeps `el` where it landed for 1.5 s while content around it changes size
 *  (a figure drawn in place of its placeholder, a font arriving), until the visitor scrolls, types or touches. */
function holdPlace(el: HTMLElement, body: HTMLElement | null) {
  if (!body || typeof ResizeObserver === 'undefined') return;
  const at = el.getBoundingClientRect().top - body.getBoundingClientRect().top;
  const content = el.closest('[data-testid="inl-theory-column"]') ?? body;
  const ro = new ResizeObserver(() => {
    const now = el.getBoundingClientRect().top - body.getBoundingClientRect().top;
    if (Math.abs(now - at) > 0.5) body.scrollTop += now - at;
  });
  const stop = () => {
    ro.disconnect();
    window.clearTimeout(timer);
    for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) body.removeEventListener(e, stop);
  };
  const timer = window.setTimeout(stop, 1500);
  for (const e of ['wheel', 'touchstart', 'keydown', 'pointerdown'] as const) body.addEventListener(e, stop, { passive: true });
  ro.observe(content);
}

export default function Theory({ references, at, part = null, seq, focus, head }: TheoryProps) {
  const { t } = useI18n();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const [closed, setClosed] = useState<Partial<Record<TheoryTopic, boolean>>>({});
  const [inView, setInView] = useState<string | null>(null);
  // K20 (BL482): "Print" (and Ctrl+P) first draws every figure: the count while they come, shown after 150 ms.
  const [printing, setPrinting] = useState<{ done: number; all: number; left: number | null } | null>(null);
  const printRun = useRef(0);

  const printAll = async () => {
    const run = ++printRun.current;
    setClosed({});
    for (const id of PLACED) requestFig(id);
    const t0 = performance.now();
    for (;;) {
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      if (run !== printRun.current) return;
      const d = drawnFigs(rootRef.current);
      const ms = performance.now() - t0;
      if (d.done >= d.all || d.failed || ms > 30000) break;
      if (ms >= 150) setPrinting({ done: d.done, all: d.all, left: ms > 1000 && d.done > 0 ? Math.ceil(((d.all - d.done) * ms) / d.done / 1000) : null });
    }
    setPrinting(null);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(() => r(null))));
    if (run === printRun.current) window.print();
  };
  const printRef = useRef(printAll);
  printRef.current = printAll;

  // K20 (BL477, BL482): a print from the browser's menu opens every topic and asks for every figure at once (those whose
  // chunk is there draw before the page is laid out for paper; "Print" and Ctrl+P wait for all of them), on the light
  // look; afterwards the shown look comes back. Ctrl+P (⌘P) on the tab goes through "Print".
  useEffect(() => {
    let undo: (() => void) | null = null;
    const before = () => {
      flushSync(() => {
        setClosed({});
        for (const id of PLACED) requestFig(id);
      });
      // A topic folded just now may not be in `closed` yet (its toggle event is still queued): opened in the page too.
      for (const d of rootRef.current?.querySelectorAll('details[data-topic]') ?? []) (d as HTMLDetailsElement).open = true;
      undo = lightForPrint();
    };
    const after = () => {
      undo?.();
      undo = null;
    };
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey || e.key.toLowerCase() !== 'p' || e.defaultPrevented) return;
      if (e.target instanceof Element && e.target.closest('[role=dialog], [aria-modal=true]')) return;
      e.preventDefault();
      void printRef.current();
    };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    window.addEventListener('keydown', onKey);
    return () => {
      printRun.current++;
      after();
      window.removeEventListener('beforeprint', before);
      window.removeEventListener('afterprint', after);
      window.removeEventListener('keydown', onKey);
    };
  }, []);

  // Each opening: the topic asked for is opened, scrolled to the top of the view and given the focus (its summary,
  // which holds the heading); with no topic the view goes to its top (the frame focuses the title).
  useEffect(() => {
    if (at) setClosed((was) => (was[at] ? { ...was, [at]: false } : was));
    const raf = requestAnimationFrame(() => {
      const body = rootRef.current?.closest<HTMLElement>('[data-theory-body]') ?? null;
      if (!at) {
        if (body) body.scrollTop = 0;
        return;
      }
      // K20 (BL421): a figure's own paragraph, its title focused and held in place while figures above it arrive.
      const sub = part ? document.getElementById(partId({ topic: at, part })) : null;
      if (sub) {
        scrollBodyTo(sub, body);
        if (focus) sub.querySelector<HTMLElement>('h5')?.focus({ preventScroll: true });
        holdPlace(sub, body);
        return;
      }
      const el = document.getElementById(theoryId(at));
      scrollBodyTo(el, body);
      if (focus) el?.querySelector<HTMLElement>(':scope > summary')?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [at, part, seq, focus]);

  // The contents list marks the topic in view (the last one whose top has passed the view's upper third).
  useEffect(() => {
    const body = rootRef.current?.closest<HTMLElement>('[data-theory-body]');
    if (!body) return;
    let raf = 0;
    const mark = () => {
      raf = 0;
      const top = body.getBoundingClientRect().top + body.clientHeight / 3;
      let cur: string | null = null;
      for (const id of [...THEORY_TOPICS.map(theoryId), REFS_ID]) {
        const el = document.getElementById(id);
        if (el && el.getBoundingClientRect().top <= top) cur = id;
      }
      setInView(cur ?? theoryId(THEORY_TOPICS[0]));
    };
    const onScroll = () => {
      if (!raf) raf = requestAnimationFrame(mark);
    };
    mark();
    body.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      body.removeEventListener('scroll', onScroll);
      if (raf) cancelAnimationFrame(raf);
    };
  }, []);

  // A citation, the references' entry of the contents or another in-page link inside the theory moves the view to its
  // target (not the page) and gives the target the focus; links to topics are useTheoryTab's.
  const onClick = (event: React.MouseEvent<HTMLDivElement>) => {
    const link = (event.target as Element).closest?.('a[href^="#"]');
    const hash = link?.getAttribute('href') ?? '';
    if (!link || toTab(hash)) return;
    const target = document.getElementById(decodeURIComponent(hash.slice(1)));
    if (!target || !rootRef.current?.contains(target)) return;
    event.preventDefault();
    const body = rootRef.current.closest<HTMLElement>('[data-theory-body]');
    // T4: a figure not drawn yet starts loading now; its placeholder has its final size, and `holdPlace` keeps it at the
    // top of the view while figures around it arrive.
    const fig = target.closest<HTMLElement>('figure[data-no]');
    if (fig?.id.startsWith('inl-fig-')) requestFig(fig.id.slice(8));
    const go = () => {
      scrollBodyTo(target, body);
      if (!target.hasAttribute('tabindex')) target.setAttribute('tabindex', '-1');
      target.focus({ preventScroll: true });
      holdPlace(target, body);
    };
    // A figure in a folded topic (D70): the topic opens (its toggle event keeps `closed` in step), then the view moves.
    const folded = target.closest('details');
    if (folded && !folded.open) {
      folded.open = true;
      requestAnimationFrame(go);
    } else go();
  };

  // `{fig:<id>}` in a paragraph's words → a link "Figure n" (D70).
  const withFigs = (s: string): React.ReactNode => {
    if (s.indexOf('{fig:') < 0) return s;
    const out: React.ReactNode[] = [];
    let last = 0;
    for (const m of s.matchAll(FIG_REF)) {
      const at = m.index ?? 0;
      out.push(s.slice(last, at));
      const no = FIG_NO.get(m[1]);
      out.push(
        no ? (
          <a key={at} href={`#${figDomId(m[1])}`} className={css.figRef} data-fig-ref={m[1]}>
            {t('inl.th.fig.ref', { n: no })}
          </a>
        ) : (
          m[0]
        ),
      );
      last = at + m[0].length;
    }
    out.push(s.slice(last));
    return out;
  };

  // Made on every render: the numbers follow the order of the citations below, and the list comes last.
  const bib = new Bibliography(references);
  const loc = (l: Loc | undefined): string => {
    if (!l) return '';
    const parts = [l.cl && `${t('inl.th.cl')} ${l.cl}`, l.sec && `§${l.sec}`, l.eq && `${t('inl.th.eq')} ${l.eq}`].filter(Boolean);
    return parts.length ? ` (${parts.join(', ')})` : '';
  };
  const cites = (list: readonly Cite[]) => (
    <span className={css.cites}>
      {list.map(([key, l], i) => (
        <React.Fragment key={key}>
          {i > 0 ? '; ' : ' '}
          {bib.cite(key)}
          {l && <span className={css.loc}>{loc(l)}</span>}
        </React.Fragment>
      ))}
    </span>
  );

  const tocLink = (id: string, href: string, text: string) => (
    <li key={id}>
      <a href={href} aria-current={inView === id ? 'location' : undefined}>
        {text}
      </a>
    </li>
  );
  return (
    <div ref={rootRef} id={THEORY_ID} className={css.theory} data-testid="inl-theory" onClick={onClick}>
      <div className={css.headArea}>{head}</div>
      <nav aria-label={t('inl.th.contents')} className={css.contents} data-testid="inl-theory-toc">
        <h3>{t('inl.th.contents')}</h3>
        <ol>
          {THEORY_TOPICS.map((id) => tocLink(theoryId(id), theoryHref(id), t(`inl.th.topic.${id}`)))}
          {tocLink(REFS_ID, `#${REFS_ID}`, t('inl.th.refs'))}
        </ol>
        <button type="button" className={css.print} onClick={() => void printAll()} data-testid="inl-theory-print" title={t('inl.th.printTitle')}>
          {t('inl.th.print')}
        </button>
        {printing && (
          <p className={css.printWait} role="status" data-testid="inl-theory-print-wait">
            {t(printing.left === null ? 'inl.th.printWait' : 'inl.th.printWaitLeft', { n: printing.done, all: printing.all, left: printing.left ?? 0 })}
          </p>
        )}
      </nav>
      <div className={css.column} data-testid="inl-theory-column">
        <p className={css.intro}>{t('inl.th.intro')}</p>
        {THEORY_TOPICS.map((id, n) => (
          <details
            key={id}
            id={theoryId(id)}
            className={css.topic}
            data-topic={id}
            open={!closed[id]}
            onToggle={(e) => {
              const now = e.currentTarget.open;
              setClosed((was) => (!was[id] === now ? was : { ...was, [id]: !now }));
            }}
          >
            <summary>
              <span className={css.topicNo}>{n + 1}</span>
              <h3>{t(`inl.th.topic.${id}`)}</h3>
            </summary>
            <div className={css.topicBody}>
              {BLOCKS[id].map((b, i) => {
                if ('fig' in b) {
                  const no = FIG_NO.get(b.fig);
                  return no ? <LazyFig key={i} id={b.fig} no={no} /> : null;
                }
                return 'eq' in b ? (
                  <div key={i} className={css.eq} data-testid="inl-theory-eq">
                    <KatexSpan text={b.eq} displayMode />
                  </div>
                ) : (
                  <p key={i} data-key={b.p}>
                    {withFigs(t(`inl.th.${b.p}`))}
                    {b.cites && cites(b.cites)}
                  </p>
                );
              })}
              <TheoryParts topic={id} />
            </div>
          </details>
        ))}
        <section id={REFS_ID} className={css.refs} data-testid="inl-theory-refs" aria-label={t('inl.th.refs')}>
          <h3>{t('inl.th.refs')}</h3>
          {bib.list()}
        </section>
      </div>
    </div>
  );
}
