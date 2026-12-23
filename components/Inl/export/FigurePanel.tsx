/**
 * E5b (D82, D84, D86): the Export tab's Figure settings of the chosen figure, in the plotter's Inspector sections and
 * rows (`Section`, `Field`, `Row`, `PlSelect`; the INL Inspector's inputs): its source (the sources of its type that
 * give its chart) and chart (the source's charts), the chart's options (the pair's layout, the Sweep's lanes, a
 * one-code chart's code or the largest spread), the axis ranges per panel with Fit and "Copy the Analyser's zoom"
 * (once: later zooms there never reach the figure), the axis labels with the chart's own words as placeholders, the
 * traces in the plotter's trace rows (a row's press opens its look: colour, width, line style, markers, size, opacity,
 * name in the legend, as TraceInspector.tsx's), the title, its own legend or the look's, its notes (kept from the
 * Analyser or added as text) and its own size over the page's. Every change is one edit of the doc (one undo entry)
 * and the preview draws it at once. The rows come from the figure's plain build, which the preview hands over.
 */
import { useState } from 'react';
import { catalogKind, defaultOptions, kindsFor } from '../../../lib/inl/exportTab/catalog';
import { isPairId } from '../../../lib/inl/pairLane';
import { FIT_VIEW, LEGEND_SPOTS, LINE_STYLES, MARKER_SHAPES, TRACE_RANGE, type ExportEdit, type ExportFigure, type ExportLook, type FigurePanelView, type LegendLook, type LegendSpot, type SourceRef, type TraceLook } from '../../../lib/inl/exportTab/doc';
import { newNote, nextNoteId, type InlNote } from '../../../lib/inl/plot/annotate';
import type { ChartPanel, ChartTrace } from '../../../lib/inl/plot/frame';
import type { Built } from '../../../lib/inl/plot/frameLook';
import { chartKey, viewOf } from '../../../lib/inl/plot/view';
import { SETUP_LIMITS } from '../../../lib/plotter/exportPresets';
import type { LineStyle, MarkerShape } from '../../../lib/plotter/types';
import { useI18n } from '../../../lib/ui/i18n';
import '../../../lib/ui/i18nRegister/inlLooks2';
import ColorSwatchPicker from '../../UI/ColorSwatchPicker';
import { Field, Row, Section } from '../../Plotter/inspector/Field';
import type { PlOption } from '../../Plotter/PlSelect';
import pl from '../../../styles/Plotter.module.css';
import s from '../../../styles/InlSettings.module.css';
import css from '../../../styles/InlExportTab.module.css';
import { getViews } from '../plotViews';
import { codesChoice, withoutCodes, type CodeRange } from '../../../lib/inl/export/figCodes';
import { Buttons, CheckField, ChoiceField, fmt, NumField, TextField } from './fields';
import { ARCH_OPTIONS, SWEEP_LANES, stackOn, sweepTraces } from './figureInput';
import { isStackKind, stackSharesX } from '../../../lib/inl/export/stack';
import { RAMP_COUNTS, SUM_RANGE, theoryIdOf } from '../../../lib/inl/export/theoryDraw';
import { theoryEntries } from '../../../lib/inl/export/theoryLegend';
import { fmtNum } from '../../../lib/inl/theory/frame';
import type { SourceEntry } from './inputs/facts';
import type { InlSession } from '../useInlSession';
import { allOptions } from '../../../lib/inl/export/settlingOf';
import SettlingFields from './SettlingFields';
import { GUIDE_OPTIONS, takesGuides } from './inputs/guides';
import { paletteLooks } from './look';
import { sharesCodes } from './combine';
import { swapParts } from '../../../lib/inl/exportTab/parts';

/** How the tab applies an edit: `label` over E1's, `also` applied after it in the same undo entry, `merge` a key for
 *  edits that come fast (the colour picker). */
export type EditOpts = { label?: string; also?: readonly ExportEdit[]; merge?: string };
export type EditFn = (e: ExportEdit, o?: EditOpts) => void;

const keyOf = (r: Pick<SourceRef, 'kind' | 'id'>) => `${r.kind}:${r.id}`;
const AXES = ['x', 'y'] as const;

/** The chart's own axis labels per `<panel>.<axis>` in a plain build: the turned text left of a panel (y), the lowest
 *  centred text under it and above the next panel (x). Placeholders only. */
export function axisWords(b: Built | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!b) return out;
  const texts = b.list.items.filter((i): i is Extract<typeof i, { k: 'text' }> => i.k === 'text');
  for (const p of b.panels) {
    let y: (typeof texts)[number] | undefined;
    for (const q of texts) if (q.rotate && q.x < p.x && q.y >= p.y && q.y <= p.y + p.h && (!y || q.x > y.x)) y = q;
    if (y) out[`${p.id}.y`] = y.text;
    const below = Math.min(...b.panels.filter((o) => o !== p && o.y > p.y + p.h).map((o) => o.y), Infinity);
    let x: (typeof texts)[number] | undefined;
    for (const q of texts) if (!q.rotate && q.align === 'center' && Math.abs(q.x - (p.x + p.w / 2)) < 2 && q.y > p.y + p.h && q.y < below && (!x || q.y > x.y)) x = q;
    if (x) out[`${p.id}.x`] = x.text;
  }
  return out;
}

function TraceLookFields({ fig, tr, look, colour, edit }: { fig: ExportFigure; tr: ChartTrace; look: TraceLook; colour: string; edit: EditFn }) {
  const { t } = useI18n();
  const put = (patch: Partial<TraceLook>, merge?: string) => {
    const next: TraceLook = { ...look, ...patch };
    for (const k of Object.keys(next) as (keyof TraceLook)[]) if (next[k] === undefined) delete next[k];
    edit({ kind: 'trace', id: fig.id, trace: tr.id, look: Object.keys(next).length ? next : null }, merge ? { merge } : undefined);
  };
  const lines = tr.kind === 'line' || tr.kind === 'guide';
  const markers = tr.kind === 'line' || tr.kind === 'points';
  const marker = look.marker ?? tr.drawn?.marker ?? 'none';
  return (
    <div className={css.traceLook} data-testid="inl-xt-trace-look" data-trace={tr.id}>
      <Field label={t('inl.look.colour')} group>
        <ColorSwatchPicker value={colour} ariaLabel={t('inl.looks.colourOf', { name: tr.label })} testId="inl-xt-t-colour" onChange={(c) => put({ colour: c }, `colour:${fig.id}:${tr.id}`)} />
      </Field>
      {lines && (
        <>
          <NumField label={t('inl.look.width')} unit="pt" value={look.width ?? tr.drawn?.width ?? 1} min={TRACE_RANGE.width[0]} max={TRACE_RANGE.width[1]} onCommit={(v) => put({ width: v ?? undefined })} testId="inl-xt-t-width" />
          <ChoiceField<LineStyle> label={t('inl.look.dash')} value={look.dash ?? tr.drawn?.dash ?? 'solid'} options={LINE_STYLES.map((d): PlOption<LineStyle> => [d, t(`inl.look.dash.${d}`)])} onChange={(v) => put({ dash: v })} testId="inl-xt-t-dash" />
        </>
      )}
      {markers && (
        <>
          <ChoiceField<MarkerShape> label={t('inl.look.marker')} value={marker} options={MARKER_SHAPES.map((m): PlOption<MarkerShape> => [m, t(`inl.look.marker.${m}`)])} onChange={(v) => put({ marker: v })} testId="inl-xt-t-marker" />
          <NumField label={t('inl.look.markerSize')} unit="pt" disabled={marker === 'none'} value={look.markerSize ?? tr.drawn?.markerSize ?? 4} min={TRACE_RANGE.markerSize[0]} max={TRACE_RANGE.markerSize[1]} onCommit={(v) => put({ markerSize: v ?? undefined })} testId="inl-xt-t-markerSize" />
        </>
      )}
      <NumField label={t('inl.look.opacity')} unit="%" value={Math.round((look.opacity ?? 1) * 100)} min={10} max={100} onCommit={(v) => put({ opacity: v === null || v === 100 ? undefined : v / 100 })} testId="inl-xt-t-opacity" />
      <TextField label={t('inl.look.name')} value={look.label ?? ''} placeholder={tr.label} max={TRACE_RANGE.label} onCommit={(v) => put({ label: v || undefined })} testId="inl-xt-t-label" />
      <Row>
        <button type="button" className={s.back} disabled={!Object.keys(look).some((k) => k !== 'hidden')} onClick={() => put({ colour: undefined, width: undefined, dash: undefined, marker: undefined, markerSize: undefined, opacity: undefined, label: undefined })} data-testid="inl-xt-t-reset">
          {t('inl.look.reset')}
        </button>
      </Row>
    </div>
  );
}

export interface FigurePanelProps {
  /** The session (K27c: the settling figure's visits and bands). */
  x: InlSession;
  fig: ExportFigure;
  look: ExportLook;
  entries: readonly SourceEntry[];
  /** The figure's plain build (the preview's), or null until drawn. */
  built: Built | null;
  label(r: SourceRef): string;
  /** The name a new figure of `ref` and `kind` gets. */
  autoName(ref: SourceRef, kind: string): string;
  edit: EditFn;
  /** K19b (BL490): the note waiting to be placed by a click on the preview, and the switch of it. */
  placing?: 'textbox' | 'arrow' | null;
  onPlace?(kind: 'textbox' | 'arrow' | null): void;
  /** K27b (BL599): no INL limit is typed in the Analyser (the limit's check box says so). */
  noLimit?: boolean;
  /** K23: the codes the page's charts of an ADC figure show (null: all), by chart where a combined figure has two. */
  pageRanges?: readonly { letter: string; range: CodeRange | null }[];
}

/** K19b (BL490): a note's place in data units for its fields (6 significant digits). */
const placeNum = (v: number | undefined) => (v === undefined || !Number.isFinite(v) ? null : Number(v.toPrecision(6)));

export default function FigurePanel({ x, fig, look, entries, built, label, autoName, edit, placing = null, onPlace, noLimit = false, pageRanges = [] }: FigurePanelProps) {
  const { t, locale } = useI18n();
  const [shut, setShut] = useState<ReadonlySet<string>>(new Set());
  const [open, setOpen] = useState<string | null>(null);
  const sec = (id: string) => ({ id, open: !shut.has(id), testId: 'inl-xt', title: t(`inl.xt.sec.${id}`), onToggle: () => setShut((o) => { const n = new Set(o); if (!n.delete(id)) n.add(id); return n; }) });
  const id = fig.id;
  // K19c (BL478): a theory figure has its chart, title and size; no axes or traces of its own; K27b (BL703):
  // a legend, when it has curves to name, and notes on its panels.
  const theory = fig.source.kind === 'theory';
  const noLegend = theory && !theoryEntries(theoryIdOf(fig.kind) ?? '').length;
  const entry = entries.find((e) => keyOf(e.ref) === keyOf(fig.source));
  const spec = catalogKind(fig.kind);
  const pair = !!entry?.facts.pair;

  // Source and chart: replaced in one undo entry, renamed with them while the name is still the one it was given.
  const renamed = (ref: SourceRef, kind: string): ExportEdit[] => (fig.name === autoName(fig.source, fig.kind) ? [{ kind: 'rename', id, name: autoName(ref, kind) }] : []);
  const rest = { options: fig.options, code: fig.code, view: fig.view, looks: fig.looks, notes: fig.notes, title: fig.title, labels: fig.labels, legend: fig.legend, size: fig.size, inBatch: fig.inBatch, ...(fig.parts ? { parts: fig.parts } : {}) };
  const sources = entries.filter((e) => e.ref.kind === fig.source.kind && kindsFor(e.facts).some((k) => k.kind === fig.kind && k.available));
  const setSource = (key: string) => {
    const e = entries.find((q) => keyOf(q.ref) === key);
    if (!e) return;
    edit({ kind: 'replace', id, figure: { ...rest, kind: fig.kind, source: e.ref, options: { ...defaultOptions(fig.kind, e.facts.pair), ...(fig.kind === 'settling' ? allOptions(fig.options) : fig.options) } } }, { label: t('inl.xt.undo.source', { name: fig.name }), also: renamed(e.ref, fig.kind) });
  };
  const kinds = entry ? kindsFor(entry.facts).filter((k) => k.available && k.group !== 'data') : [];
  const setKind = (kind: string) => {
    if (!entry) return;
    edit({ kind: 'replace', id, figure: { ...rest, kind, source: fig.source, options: defaultOptions(kind, pair), code: null, view: FIT_VIEW, looks: {}, notes: [], labels: {} } }, { label: t('inl.xt.undo.kind', { name: fig.name }), also: renamed(fig.source, kind) });
  };
  const option = (key: string, v: string) => edit({ kind: 'options', id, options: { ...fig.options, [key]: v } });
  // K18b (BL497): a number option; empty (null) is 0, the chart's own choice.
  const numOption = (key: string, v: number | null) => edit({ kind: 'options', id, options: { ...fig.options, [key]: v === null || !(v > 0) ? 0 : v } });
  const optNum = (key: string) => (typeof fig.options[key] === 'number' && (fig.options[key] as number) > 0 ? (fig.options[key] as number) : null);

  // Axes: the drawn domains are the fields' placeholders; a set end keeps the other where it is drawn.
  const panels: readonly ChartPanel[] = built?.panels ?? [];
  const words = axisWords(built);
  // A shared x axis is set on the panel that owns it (view.ts `ownerOf`).
  const owner = (p: ChartPanel, axis: 'x' | 'y') => (axis === 'x' && p.xFrom ? p.xFrom : p.id);
  const setRange = (p: ChartPanel, axis: 'x' | 'y', end: 0 | 1, v: number | null) => {
    const pid = owner(p, axis);
    const cur: FigurePanelView = fig.view.panels[pid] ?? {};
    const drawn: [number, number] = axis === 'x' ? [p.x0, p.x1] : [p.y0, p.y1];
    const now = cur[axis] ?? null;
    let next: readonly [number, number] | null;
    if (v === null) next = null;
    else {
      const pairv: [number, number] = now ? [now[0], now[1]] : [drawn[0], drawn[1]];
      pairv[end] = v;
      if (!(pairv[1] > pairv[0])) return;
      next = pairv;
    }
    const pv: FigurePanelView = { ...cur, [axis]: next };
    if (!pv.x) delete pv.x;
    if (!pv.y) delete pv.y;
    const all = { ...fig.view.panels, [pid]: pv };
    if (!pv.x && !pv.y) delete all[pid];
    edit({ kind: 'view', id, view: { panels: all } });
  };
  // K23: which codes an ADC figure shows; a choice takes its own axes away, and Fit all shows all codes.
  const codes = codesChoice(fig);
  const setCodes = (v: string, view = withoutCodes(fig)) =>
    (v === 'page' || v === 'all') && edit({ kind: 'replace', id, figure: { ...rest, kind: fig.kind, source: fig.source, options: { ...fig.options, codes: v }, view } }, { label: t('inl.xt.undo.codes', { name: fig.name }) });
  const ranged = pageRanges.some((p) => p.range);
  const follows = (codes === 'page' || codes === 'each') && ranged;
  // K28: two charts that show different codes on the page are named by their letters.
  const oneRange = pageRanges.every((p) => String(p.range) === String(pageRanges[0].range)) ? pageRanges[0]?.range : null;
  const pageWords = oneRange
    ? t('inl.xt.f.codes.pageAt', { a: oneRange[0], b: oneRange[1] })
    : ranged
      ? t('inl.xt.f.codes.pageEach', { list: pageRanges.map((p) => `(${p.letter}) ${p.range ? t('inl.xt.f.codes.at', { a: p.range[0], b: p.range[1] }) : t('inl.xt.f.codes.allOf')}`).join(', ') })
      : t('inl.xt.f.codes.page');
  const fit = (p: ChartPanel | null) => {
    if (!p && codes) return setCodes('all', FIT_VIEW);
    if (!p) return edit({ kind: 'view', id, view: FIT_VIEW });
    const all = { ...fig.view.panels };
    delete all[p.id];
    edit({ kind: 'view', id, view: { panels: all } });
  };
  const analyserView = viewOf(getViews(), chartKey(fig.kind, fig.source.id));
  const hasZoom = Object.values(analyserView.panels).some((v) => !!(v && (v.x || v.y)));

  // Traces: the palette's looks under the figure's own.
  const traces: readonly ChartTrace[] = built?.traces ?? [];
  const pal = paletteLooks(traces, look.palette);
  const legend: LegendLook = fig.legend ?? look.legend;
  const placeOf = (lg: LegendLook): LegendSpot | 'free' => (typeof lg.place === 'string' ? lg.place : 'free');
  const placeOpts: PlOption<LegendSpot | 'free'>[] = [...LEGEND_SPOTS.map((p): PlOption<LegendSpot | 'free'> => [p, t(`inl.xt.f.place.${p}`)]), ...(placeOf(legend) === 'free' ? [['free', t('inl.xt.f.place.free')] as PlOption<'free'>] : [])];
  const setLegend = (patch: Partial<LegendLook>) => edit({ kind: 'legend', id, legend: { ...legend, ...patch } });

  const notes = fig.notes as readonly InlNote[];
  const setNotes = (next: readonly InlNote[]) => edit({ kind: 'replace', id, figure: { ...rest, kind: fig.kind, source: fig.source, notes: next } }, { label: t('inl.xt.undo.notes', { name: fig.name }) });
  const addNote = () => {
    const p = panels[0];
    const n = p ? newNote('textbox', p, p.x + p.w * 0.5, p.y + p.h * 0.15, nextNoteId(notes), { text: t('inl.xt.f.noteNew') }) : null;
    if (n) setNotes([...notes, n]);
  };

  const size = fig.size;
  const lanes = sweepTraces(fig.options);

  return (
    <div className={css.panelBody} data-testid="inl-xt-figure-panel" data-id={id}>
      <Section {...sec('chart')}>
        {/* K27b (BL593): a combined figure's two charts, top to bottom, and their order turned round. */}
        {fig.parts && (
          <Field label={t('inl.xt.cb.parts')} group>
            <span className={css.lanes} data-testid="inl-xt-f-parts">
              {fig.parts.map((p, i) => (
                <span key={i} data-kind={p.kind} data-source={p.source.id}>{`(${'ab'[i]}) ${autoName(p.source, p.kind)}`}</span>
              ))}
            </span>
          </Field>
        )}
        {fig.parts && (
          <Buttons>
            <button type="button" className={s.back} onClick={() => edit({ kind: 'replace', id, figure: swapParts(fig) }, { label: t('inl.xt.cb.undoSwap', { name: fig.name }) })} data-testid="inl-xt-f-swap">
              {t('inl.xt.cb.swap')}
            </button>
          </Buttons>
        )}
        {!fig.parts && (
          <>
        <ChoiceField label={t('inl.xt.source')} value={keyOf(fig.source)} options={[...sources, ...(sources.some((e) => keyOf(e.ref) === keyOf(fig.source)) ? [] : [{ ref: fig.source }])].map((e) => [keyOf(e.ref), entry || e.ref !== fig.source ? label(e.ref) : t('inl.xt.goneSource', { name: label(e.ref) })] as const)} onChange={setSource} testId="inl-xt-f-source" />
        <ChoiceField label={t('inl.xt.f.kind')} value={fig.kind} options={(kinds.length ? kinds.map((k) => k.kind) : [fig.kind]).map((k) => [k, t(`inl.xt.kind.${k}`)] as const)} onChange={setKind} testId="inl-xt-f-kind" />
          </>
        )}
        {pair && !spec?.composed && spec?.formats !== 'file' && fig.source.kind === 'dac' && (
          <ChoiceField label={t('inl.xt.f.layout')} value={String(fig.options.layout ?? 'overlay')} options={(['overlay', 'side', 'stacked'] as const).map((v) => [v, t(`inl.xt.f.layout.${v}`)] as const)} onChange={(v) => option('layout', v)} testId="inl-xt-f-layout" />
        )}
        {spec?.oneCode && (
          <>
            <NumField label={t('inl.xt.f.code')} value={typeof fig.code === 'number' ? fig.code : null} placeholder={t('inl.xt.f.codeHint')} nullable min={0} max={2 ** 31 - 1} onCommit={(v) => edit({ kind: 'code', id, code: v === null ? 'spread' : Math.round(v) })} testId="inl-xt-f-code" />
            <CheckField label={t('inl.xt.f.spread')} checked={typeof fig.code !== 'number'} onChange={(on) => on && edit({ kind: 'code', id, code: 'spread' })} disabled={typeof fig.code !== 'number'} testId="inl-xt-f-spread" />
          </>
        )}
        {fig.kind === 'sweep' && (
          <Field label={t('inl.xt.f.lanes')} group>
            <span className={css.lanes}>
              {SWEEP_LANES.map((l) => (
                <label key={l} className={css.checkLine}>
                  <input
                    type="checkbox"
                    className={s.box}
                    checked={lanes[l]}
                    onChange={(e) => option('lanes', SWEEP_LANES.filter((q) => (q === l ? e.target.checked : lanes[q])).join(','))}
                    data-testid={`inl-xt-f-lane-${l}`}
                  />
                  <span>{t(`inl.xt.f.lane.${l}`)}</span>
                </label>
              ))}
            </span>
          </Field>
        )}
        {fig.kind === 'sweep' && (
          <>
            <NumField label={t('inl.xt.f.sweepFrom')} unit="s" value={optNum('from')} placeholder={t('inl.xt.f.sweepStart')} nullable min={0} onCommit={(v) => numOption('from', v)} testId="inl-xt-f-sweep-from" />
            <NumField label={t('inl.xt.f.sweepTo')} unit="s" value={optNum('to')} placeholder={t('inl.xt.f.sweepEnd')} nullable min={0} onCommit={(v) => numOption('to', v)} testId="inl-xt-f-sweep-to" />
          </>
        )}
        {/* K26b (BL592): K7p's choices (the weighted polynomial, the bounds, Up/down's bars and offset, the pair's noise). */}
        {(spec?.options ?? []).filter((q) => q.key in ARCH_OPTIONS && (q.key !== 'pairNoise' || isPairId(fig.source.id))).map((q) => (
          <CheckField key={q.key} label={t(`inl.xt.f.opt.${q.key}`)} checked={fig.options[q.key] === 'on'} onChange={(on) => option(q.key, on ? 'on' : 'off')} testId={`inl-xt-f-opt-${q.key}`} />
        ))}
        {/* K27b (BL599): a comparison chart's guides and the typed limit. */}
        {takesGuides(fig.kind) &&
          GUIDE_OPTIONS.map((k) => (
            <CheckField key={k} label={t(`inl.xt.f.opt.${k}`)} hint={k === 'limit' && noLimit ? t('inl.xt.f.opt.noLimit') : undefined} checked={fig.options[k] === 'on'} onChange={(on) => option(k, on ? 'on' : 'off')} testId={`inl-xt-f-opt-${k}`} />
          ))}
        {codes && (
          <ChoiceField label={t('inl.xt.f.codes')} value={codes}
            options={[['page', pageWords] as const, ['all', t('inl.xt.f.codes.all')] as const, ...(codes === 'own' || codes === 'each' ? [[codes, t(`inl.xt.f.codes.${codes}`)] as const] : [])]}
            onChange={(v) => setCodes(v)} testId="inl-xt-f-codes" />
        )}
        {isStackKind(fig.kind) && (
          <>
            <CheckField label={t('inl.xt.f.letters')} checked={stackOn(fig.options, 'letters')} onChange={(on) => option('letters', on ? 'on' : 'off')} testId="inl-xt-f-letters" />
            {(fig.parts ? sharesCodes(fig.parts) : stackSharesX(fig.kind)) && <CheckField label={t('inl.xt.f.sharex')} checked={stackOn(fig.options, 'sharex')} onChange={(on) => option('sharex', on ? 'on' : 'off')} testId="inl-xt-f-sharex" />}
          </>
        )}
        {theory && fig.kind === 'theory-sum' && (
          <NumField label={t('inl.xt.th.delta')} unit="LSB" value={typeof fig.options.delta === 'number' ? fig.options.delta : 0} min={SUM_RANGE.min} max={SUM_RANGE.max} step={SUM_RANGE.step} onCommit={(v) => edit({ kind: 'options', id, options: { ...fig.options, delta: v === null ? 0 : Number((Math.round(v / SUM_RANGE.step) * SUM_RANGE.step).toFixed(2)) } })} testId="inl-xt-th-delta" />
        )}
        {theory && fig.kind === 'theory-ramp' && (
          <ChoiceField label={t('inl.xt.th.samples')} value={String(typeof fig.options.pos === 'number' ? fig.options.pos : 2)} options={RAMP_COUNTS.map((n, i) => [String(i), fmtNum(n, 0, locale === 'nb' ? 'nb' : 'en')] as const)} onChange={(v) => edit({ kind: 'options', id, options: { ...fig.options, pos: Number(v) } })} testId="inl-xt-th-samples" />
        )}
        {theory && <p className={s.note} data-testid="inl-xt-th-note">{t('inl.xt.th.note')}</p>}
        {/* K27c (BL591): every visit, a band of visit lengths or one step. */}
        {fig.kind === 'settling' && <SettlingFields x={x} fig={fig} onOptions={(options) => edit({ kind: 'options', id, options })} />}
        {fig.kind === 'settling' && (
          <NumField label={t('inl.xt.f.offsets')} value={optNum('offsets')} placeholder={t('inl.xt.f.offsetsAuto')} nullable min={1} max={100000} step={1} onCommit={(v) => numOption('offsets', v === null ? null : Math.round(v))} testId="inl-xt-f-offsets" />
        )}
      </Section>

      {!theory && (
      <Section {...sec('axes')}>
        {panels.length === 0 && <p className={s.note}>{t('inl.xt.f.noAxes')}</p>}
        {panels.map((p, i) => (
          <div key={p.id} className={css.panelGroup} data-testid="inl-xt-f-panel" data-panel={p.id}>
            {panels.length > 1 && <h4 className={css.subHead}>{t('inl.xt.f.panel', { n: i + 1 })}</h4>}
            {AXES.filter((a) => a === 'y' || !p.xFrom || !panels.some((o) => o.id === p.xFrom)).map((a) => {
              const set = fig.view.panels[owner(p, a)]?.[a] ?? null;
              const drawn = a === 'x' ? [p.x0, p.x1] : [p.y0, p.y1];
              const A = a.toUpperCase();
              return (
                <div key={a}>
                  {([0, 1] as const).map((end) => (
                    <NumField key={end} label={t(end === 0 ? 'inl.xt.f.from' : 'inl.xt.f.to', { axis: A })} value={set ? set[end] : null} placeholder={fmt(drawn[end])} nullable onCommit={(v) => setRange(p, a, end, v)} testId="inl-xt-f-range" data={{ 'data-panel': p.id, 'data-axis': a, 'data-end': String(end) }} />
                  ))}
                  <TextField label={t('inl.xt.f.label', { axis: A })} value={fig.labels[`${p.id}.${a}`] ?? ''} placeholder={words[`${p.id}.${a}`] ?? ''} onCommit={(v) => edit({ kind: 'label', id, axis: `${p.id}.${a}`, text: v || null })} testId="inl-xt-f-label" data={{ 'data-axis': `${p.id}.${a}` }} />
                </div>
              );
            })}
            <Buttons>
              <button type="button" className={s.back} title={t('inl.xt.f.fitTip')} disabled={!fig.view.panels[p.id]} onClick={() => fit(p)} data-testid="inl-xt-f-fit">
                {t('inl.xt.f.fit')}
              </button>
            </Buttons>
          </div>
        ))}
        <Buttons>
          <button type="button" className={s.back} disabled={!Object.keys(fig.view.panels).length && !follows} onClick={() => fit(null)} data-testid="inl-xt-f-fitall">
            {t('inl.xt.f.fitAll')}
          </button>
          <button type="button" className={s.back} title={hasZoom ? t('inl.xt.f.copyZoomTip') : t('inl.xt.f.copyZoomNone')} disabled={!hasZoom} onClick={() => edit({ kind: 'view', id, view: analyserView }, { label: t('inl.xt.undo.copyZoom', { name: fig.name }) })} data-testid="inl-xt-f-copyzoom">
            {t('inl.xt.f.copyZoom')}
          </button>
        </Buttons>
      </Section>
      )}

      {!theory && (
      <Section {...sec('traces')}>
        {traces.length === 0 && <p className={s.note}>{t('inl.xt.f.noTraces')}</p>}
        <div className={pl.traceList} role="list" aria-label={t('inl.xt.sec.traces')}>
          {traces.map((tr) => {
            const own = fig.looks[tr.id] ?? {};
            const colour = own.colour ?? pal[tr.id]?.colour ?? tr.colour;
            const name = own.label ?? tr.label;
            const isOpen = open === tr.id;
            return (
              <div key={tr.id} role="listitem" className={css.traceItem}>
                <div className={`${pl.traceRow} ${css.row} ${isOpen ? pl.traceRowSelected : ''}`} data-testid="inl-xt-trace" data-trace={tr.id} data-kind={tr.kind} data-panel={tr.panel} data-hidden={own.hidden ? 'true' : 'false'}>
                  <input type="checkbox" className={css.check} checked={!own.hidden} aria-label={`${t('inl.xt.f.shown')}: ${name}`} onChange={(e) => edit({ kind: 'trace', id, trace: tr.id, look: (() => { const n: TraceLook = { ...own }; if (e.target.checked) delete n.hidden; else n.hidden = true; return Object.keys(n).length ? n : null; })() })} data-testid="inl-xt-t-shown" />
                  <span className={pl.traceSwatch} style={{ background: colour, opacity: own.hidden ? 0.4 : 1 }} aria-hidden="true" />
                  <button type="button" className={css.name} aria-expanded={isOpen} aria-label={t('inl.xt.f.traceOpen', { name })} onClick={() => setOpen(isOpen ? null : tr.id)} data-testid="inl-xt-t-open">
                    <span className={pl.traceLabel} title={name}>{name}</span>
                  </button>
                </div>
                {isOpen && <TraceLookFields fig={fig} tr={tr} look={own} colour={colour} edit={edit} />}
              </div>
            );
          })}
        </div>
      </Section>
      )}

      <Section {...sec('text')}>
        <TextField label={t('inl.xt.f.title')} value={fig.title} placeholder={t('inl.xt.f.titleHint')} onCommit={(v) => edit({ kind: 'title', id, title: v })} testId="inl-xt-f-title" />
        {noLegend && <p className={s.note} data-testid="inl-xt-th-nolegend">{t('inl.xt.th.noLegend')}</p>}
        {!noLegend && (
          <>
        <CheckField label={t('inl.xt.f.legendOwn')} hint={fig.legend ? undefined : t('inl.xt.f.legendOwnHint')} checked={!!fig.legend} onChange={(on) => edit({ kind: 'legend', id, legend: on ? { ...look.legend } : null })} testId="inl-xt-f-legend-own" />
        <ChoiceField<LegendSpot | 'free'> label={t('inl.xt.f.place')} value={placeOf(legend)} options={placeOpts} disabled={!fig.legend} onChange={(v) => v !== 'free' && setLegend({ place: v })} testId="inl-xt-f-legend-place" />
        <NumField label={t('inl.xt.f.columns')} value={legend.columns} min={1} max={6} disabled={!fig.legend} onCommit={(v) => v !== null && setLegend({ columns: Math.round(v) })} testId="inl-xt-f-legend-cols" />
        <CheckField label={t('inl.xt.f.box')} checked={legend.frame} disabled={!fig.legend} onChange={(on) => setLegend({ frame: on })} testId="inl-xt-f-legend-frame" />
          </>
        )}
      </Section>

      <Section {...sec('notes')}>
        {notes.length === 0 && <p className={s.note}>{t('inl.xt.f.notesNone')}</p>}
        {notes.map((n, i) => (
          <div key={n.id} className={css.noteRow} data-testid="inl-xt-note" data-note={n.id} data-kind={n.kind}>
            {n.kind === 'textbox' ? (
              <TextField label={t('inl.xt.f.noteText', { n: i + 1 })} value={n.text} max={1000} onCommit={(v) => v && setNotes(notes.map((q) => (q.id === n.id ? { ...n, text: v } : q)))} testId="inl-xt-note-text" />
            ) : (
              <p className={s.note}>{n.kind === 'arrow' ? t('inl.xt.f.noteArrow', { n: i + 1 }) : t('inl.xt.f.noteOther', { n: i + 1, kind: t('inl.ann.marker') })}</p>
            )}
            {n.kind !== 'marker' && (
              <>
                <NumField label={t(n.kind === 'arrow' ? 'inl.xt.f.noteTipX' : 'inl.xt.f.noteX')} value={placeNum(n.x)} onCommit={(v) => v !== null && setNotes(notes.map((q) => (q.id === n.id ? { ...n, x: v } : q)))} testId="inl-xt-note-x" data={{ 'data-note': n.id }} />
                <NumField label={t(n.kind === 'arrow' ? 'inl.xt.f.noteTipY' : 'inl.xt.f.noteY')} value={placeNum(n.y)} onCommit={(v) => v !== null && setNotes(notes.map((q) => (q.id === n.id ? { ...n, y: v } : q)))} testId="inl-xt-note-y" data={{ 'data-note': n.id }} />
              </>
            )}
            {n.kind === 'arrow' && (
              <>
                <NumField label={t('inl.xt.f.noteTailX')} value={placeNum(n.x2 ?? n.x)} onCommit={(v) => v !== null && setNotes(notes.map((q) => (q.id === n.id ? { ...n, x2: v, y2: n.y2 ?? n.y } : q)))} testId="inl-xt-note-x2" data={{ 'data-note': n.id }} />
                <NumField label={t('inl.xt.f.noteTailY')} value={placeNum(n.y2 ?? n.y)} onCommit={(v) => v !== null && setNotes(notes.map((q) => (q.id === n.id ? { ...n, y2: v, x2: n.x2 ?? n.x } : q)))} testId="inl-xt-note-y2" data={{ 'data-note': n.id }} />
              </>
            )}
            <Buttons>
              <button type="button" className={s.back} aria-label={t('inl.xt.f.noteRemoveOf', { n: i + 1 })} onClick={() => setNotes(notes.filter((q) => q.id !== n.id))} data-testid="inl-xt-note-remove">
                {t('inl.xt.f.noteRemove')}
              </button>
            </Buttons>
          </div>
        ))}
        <Buttons>
          <button type="button" className={s.back} disabled={!panels.length} onClick={addNote} data-testid="inl-xt-note-add">
            {t('inl.xt.f.noteAdd')}
          </button>
        </Buttons>
        {onPlace && (
          <Buttons>
            <button type="button" className={s.back} disabled={!panels.length} aria-pressed={placing === 'textbox'} title={t('inl.xt.f.placeTextTip')} onClick={() => onPlace(placing === 'textbox' ? null : 'textbox')} data-testid="inl-xt-note-place">
              {t('inl.xt.f.placeText')}
            </button>
            <button type="button" className={s.back} disabled={!panels.length} aria-pressed={placing === 'arrow'} title={t('inl.xt.f.placeArrowTip')} onClick={() => onPlace(placing === 'arrow' ? null : 'arrow')} data-testid="inl-xt-note-place-arrow">
              {t('inl.xt.f.placeArrow')}
            </button>
          </Buttons>
        )}
        {theory && <p className={s.note}>{t('inl.xt.th.notesPlace')}</p>}
        {notes.length > 0 && <p className={s.note}>{t('inl.xt.f.notesDrag')}</p>}
      </Section>

      <Section {...sec('size')}>
        <CheckField label={t('inl.xt.f.sizeOwn')} hint={size ? undefined : t('inl.xt.f.sizeOwnHint')} checked={!!size} onChange={(on) => edit({ kind: 'size', id, size: on ? { widthPt: look.setup.widthPt, heightPt: look.setup.heightPt } : null })} testId="inl-xt-f-size-own" />
        <NumField label={t('inl.xt.f.width')} unit="pt" value={size?.widthPt ?? look.setup.widthPt} min={SETUP_LIMITS.widthPt[0]} max={SETUP_LIMITS.widthPt[1]} disabled={!size} onCommit={(v) => size && v !== null && edit({ kind: 'size', id, size: { ...size, widthPt: v } })} testId="inl-xt-f-width" />
        <NumField label={t('inl.xt.f.height')} unit="pt" value={size ? size.heightPt : look.setup.heightPt} placeholder={t('inl.xt.f.heightAuto')} nullable min={SETUP_LIMITS.heightPt[0]} max={SETUP_LIMITS.heightPt[1]} disabled={!size} onCommit={(v) => size && edit({ kind: 'size', id, size: { ...size, heightPt: v } })} testId="inl-xt-f-height" />
      </Section>
    </div>
  );
}

