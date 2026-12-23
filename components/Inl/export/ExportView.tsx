/**
 * E5a (D80, D81, D83, D92): the Export tab's content, the part `exportTab` (ExportTab.tsx is its frame): the toolbar
 * row in the plotter's markup (PlotterToolbar.module.css `wrap`, `bar`, `group`, `btn`, `on`, `wideText`; Add figure ▾
 * and "Add the chart shown in the Analyser" | Fit, 100 %), the Figures panel on the left (FiguresPanel.tsx, the
 * analyser's panel head) and the preview of the chosen figure (Preview.tsx). The doc and its history are InlTool's
 * (ExportTab.tsx `useExportHold`); every change goes through E1's `applyEdit` and, unless it is a choice, `record`
 * (the tab's own Undo and Redo come in E5b). The sources are E2a's `sourceFacts`, the kinds E1's `kindsFor`: Add
 * figure ▾ chooses a source (the Analyser's at first) and lists its chart kinds by group, each disabled one with its
 * reason. A figure keeps its own source and kind: the Analyser's source, tab, zoom and looks never move it. Words in
 * lib/ui/i18n/inlExportTab*.ts, registered here.
 * E5b (D82, D84, D85): the settings on the right (the plotter's InspectorFrame under the tabs Figure · Look:
 * FigurePanel.tsx, LookPanel.tsx; collapsed to its rail), the tab's own Undo and Redo (the toolbar's end group, Ctrl+Z
 * and Ctrl+Y while the tab shows; the Analyser's handler stays out while it does), Replace for a figure like one in the
 * list, the first doc from the kept `inl.export.v1` (figures matched to the sources by kind and name) or the shared
 * page setup, a session's `export` read when the tab shows (one undo entry), and on each change the kept settings and
 * the shared page setup (`saveSetup`, D54) written.
 * E5c (D81, D88, D90–D92): the Files tab of the settings (FilesPanel.tsx), the toolbar's Files group (Save, Save all ▾,
 * Copy ▾: Outputs.tsx) with the line under the toolbar for the waits and what was saved, the preview's mode (Figure,
 * Python, TikZ, CSV: CodeView.tsx), Ctrl+S (Save) while the tab shows, the Data and documents rows (DataRows.tsx), and
 * the phone's layout: the toolbar in two lines, a figure picker over the preview, the settings, then the list.
 * E6 (D84): "Add the chart shown in the Analyser" and the Analyser's chart button (FigureButton.tsx `askShown`, taken
 * here once the doc is there, through ExportTab.tsx' `link`) copy the chart's view, trace looks (`styleOf`), legend
 * place, notes and code into the new figure (`shownCopy`); a like figure already in the list is selected instead, its
 * note offering "Replace with the Analyser's view" (`inl-xt-replace`). The root's `data-sel-*` name the selected
 * figure's kind, source, view, looks and notes (the harness).
 */
import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react';
import '../../../lib/ui/i18nRegister/inlExportTab';
import { CATALOG, defaultOptions, kindsFor, type KindState } from '../../../lib/inl/exportTab/catalog';
import type { InlNote } from '../../../lib/inl/plot/annotateForm';
import { applyEdit, DEFAULT_LEGEND, editLabel, emptyDoc, EXPORT_LIMITS, figureLike, figureOf, FIT_VIEW, NOT_UNDONE, PAIR_ID, type ExportDoc, type ExportEdit, type ExportFigure, type SourceRef } from '../../../lib/inl/exportTab/doc';
import { canRedo, canUndo, emptyHistory, record, redo, redoLabel, undo, undoLabel } from '../../../lib/inl/exportTab/history';
import { keptDoc, loadKept, matchFigures, readExport, saveKept } from '../../../lib/inl/exportTab/forms';
import { resolveFigLink, type FigLink } from '../../../lib/inl/export/figLink';
import { sameSetup } from '../../../lib/inl/exportTab/presets';
import { readPlotNote } from '../../../lib/inl/plot/annotateForm';
import type { Built } from '../../../lib/inl/plot/frameLook';
import { styleOf, type PlotsState } from '../../../lib/inl/plot/plotState';
import { chartKey } from '../../../lib/inl/plot/view';
import { viewPrefs } from '../../../lib/inl/memory/prefs';
import { loadSetup, saveSetup } from '../../../lib/plotter/exportPresets';
import { useI18n } from '../../../lib/ui/i18n';
import { IconPlus, IconRedo, IconUndo } from '../../Plotter/PlotterIcons';
import { InspectorFrame } from '../../Plotter/inspector/Frame';
import PlSelect from '../../Plotter/PlSelect';
import ToolbarMenu, { MenuItem, useCloseMenu } from '../../Plotter/ToolbarMenu';
import tb from '../../../styles/PlotterToolbar.module.css';
import s from '../../../styles/InlShell.module.css';
import ps from '../../../styles/InlPanels.module.css';
import css from '../../../styles/InlExportTab.module.css';
import type { AnalyserLink, ExportTabProps } from '../ExportTab';
import { figureOf as slotFigure } from '../figureRegistry';
import { IconLayers } from '../InlIcons';
import { PAIR_SOURCE } from '../resultSources';
import FigurePanel, { type EditOpts } from './FigurePanel';
import FiguresPanel from './FiguresPanel';
import LookPanel from './LookPanel';
import { exportShown } from '../useTheoryTab';
import { archOptions, type FigureEnv } from './figureInput';
import { subscribeViews } from '../plotViews';
import { figuresOnTimes } from '../../../lib/inl/export/figTimes';
import { adcViewsKey, pageCodes } from './pageCodes';
import { combined } from './combine';
import { partsOf } from '../../../lib/inl/exportTab/parts';
import { shownGuides } from './inputs/guides';
import { chartsNow } from '../chartView';
import { limitsOf } from '../stageEdit';
import { limitSet } from '../../../lib/inl/limits';
import { sourceFacts, THEORY_ENTRY, type SourceEntry } from './inputs/facts';
import Preview, { type Zoom } from './Preview';
import ContactSheet from './ContactSheet';
import CodeView, { type CodeFormat } from './CodeView';
import DataRows from './DataRows';
import FilesPanel from './FilesPanel';
import { autoNameWith, sessionStem } from './fileNames';
import { OutRow, OutTools, useOutputs } from './Outputs';

/** What a figure copies of the Analyser's chart (D84). */
type ShownCopy = Pick<ExportFigure, 'view' | 'looks' | 'notes' | 'legend' | 'code'> & Partial<Pick<ExportFigure, 'options'>>;

/** The Analyser's view, looks, legend place, notes and code of `kind` on its source `src` (an Analyser source id). */
function shownCopy(views: ReturnType<AnalyserLink['getViews']>, plots: PlotsState | undefined, kind: string, src: string, pick: number | null): ShownCopy {
  const key = kind === 'sweep' ? chartKey('sweep', 'lanes') : chartKey(kind, src);
  const lg = plots?.looks[kind]?.legend;
  const place = lg?.corner ?? (lg?.fx !== undefined && lg.fy !== undefined ? { fx: lg.fx, fy: lg.fy } : null);
  return {
    view: views[key]?.now ?? FIT_VIEW,
    looks: plots ? styleOf(plots, kind).traces : {},
    notes: plots?.notes[key] ?? [],
    legend: place ? { ...DEFAULT_LEGEND, place } : null,
    code: pick !== null && CATALOG.some((k) => k.kind === kind && k.oneCode) ? pick : null,
  };
}

const adcViewsKey0 = () => adcViewsKey();
const keyOf = (r: Pick<SourceRef, 'kind' | 'id'>) => `${r.kind}:${r.id}`;
const READ = { readNote: readPlotNote };
type Pane = 'figure' | 'look' | 'files';
const PANES: readonly Pane[] = ['figure', 'look', 'files'];
type Mode = 'figure' | CodeFormat;
const MODES: readonly Mode[] = ['figure', 'python', 'tikz', 'csv'];
/** A field that keeps its own text history keeps Ctrl+Z (InlTool's rule). */
const textField = (el: EventTarget | null) =>
  el instanceof HTMLTextAreaElement || (el instanceof HTMLElement && el.isContentEditable) || (el instanceof HTMLInputElement && !/^(checkbox|radio|button|range|color)$/.test(el.type));

/** The chart the Analyser shows, as a source and a kind of the catalogue, or null. */
function shownTarget(entries: readonly SourceEntry[], shown: ExportTabProps['shown']): { entry: SourceEntry; kind: string } | null {
  if (shown.sweep) {
    const entry = entries.find((e) => e.ref.kind === 'sweep');
    return entry ? { entry, kind: 'sweep' } : null;
  }
  if (!shown.source) return null;
  const id = shown.source === PAIR_SOURCE ? PAIR_ID : shown.source;
  const entry = entries.find((e) => e.ref.kind === (shown.adc ? 'adc' : 'dac') && e.ref.id === id);
  if (!entry) return null;
  const ok = (k: string | undefined) => !!k && kindsFor(entry.facts).some((q) => q.kind === k && q.available);
  const pref = viewPrefs().chart;
  const want = shown.adc ? (slotFigure('adc')?.endsWith('_transition_levels') ? 'adc-trans' : 'adc-hist') : typeof pref === 'string' ? pref : undefined;
  const kind = ok(want) ? want! : [shown.adc ? 'adc-trans' : 'inl'].find(ok);
  return kind ? { entry, kind } : null;
}

function AddPanel({ entries, start, label, onAdd }: { entries: readonly SourceEntry[]; start: string | null; label(r: SourceRef): string; onAdd(e: SourceEntry, kind: string): void }) {
  const { t } = useI18n();
  const close = useCloseMenu();
  // K19c (BL478): the theory's figures are a group under every source, not a source to choose.
  const theory = entries.find((e) => e.ref.kind === 'theory');
  const data = entries.filter((e) => e.ref.kind !== 'theory');
  const [key, setKey] = useState(() => (start && data.some((e) => keyOf(e.ref) === start) ? start : data[0] ? keyOf(data[0].ref) : ''));
  const entry = data.find((e) => keyOf(e.ref) === key);
  if (!entry && !theory) return <p className={`${ps.muted} ${css.addPanel}`}>{t('inl.xt.noData')}</p>;
  const rows: { g: string; e: SourceEntry; kinds: KindState[] }[] = [];
  for (const e of [entry, theory]) {
    if (!e) continue;
    const kinds = kindsFor(e.facts).filter((k) => k.group !== 'data');
    for (const g of new Set(kinds.map((k) => k.group))) rows.push({ g, e, kinds: kinds.filter((k) => k.group === g) });
  }
  return (
    <div className={css.addPanel} data-testid="inl-xt-add-panel" data-source={key}>
      {entry ? (
        <label className={css.addField}>
          <span>{t('inl.xt.source')}</span>
          <PlSelect value={key} options={data.map((e) => [keyOf(e.ref), label(e.ref)] as const)} onChange={setKey} ariaLabel={t('inl.xt.source')} testId="inl-xt-add-source" />
        </label>
      ) : (
        <p className={ps.muted} data-testid="inl-xt-add-nodata">{t(theory ? 'inl.xt.noDataTheory' : 'inl.xt.noData')}</p>
      )}
      {rows.map(({ g, e, kinds }) => (
        <div key={g} className={css.addGroup} role="group" aria-labelledby={`inl-xt-g-${g}`} data-group={g}>
          <h4 id={`inl-xt-g-${g}`} className={css.addHead}>{t(`inl.xt.group.${g}`)}</h4>
          {kinds.map((k) => (
            <button
              key={k.kind}
              type="button"
              className={css.kindBtn}
              disabled={!k.available}
              aria-describedby={k.reason ? `inl-xt-why-${k.kind}` : undefined}
              onClick={() => {
                onAdd(e, k.kind);
                close();
              }}
              data-testid="inl-xt-kind"
              data-kind={k.kind}
              data-available={k.available ? 'true' : 'false'}
            >
              <span>{t(`inl.xt.kind.${k.kind}`)}</span>
              {k.reason && (
                <span id={`inl-xt-why-${k.kind}`} className={css.why} data-testid="inl-xt-why">
                  {t(k.reason)}
                </span>
              )}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

export default function ExportView({ hold, x, sources, adcAll, shown, references, link }: ExportTabProps & { link: AnalyserLink }) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [mode, setMode] = useState<Mode>('figure');
  // K19a (BL495): the contact sheet of every figure in the stage, in place of the preview.
  const [sheet, setSheet] = useState(false);
  const sheetBtn = useRef<HTMLButtonElement | null>(null);
  const [note, setNote] = useState<{ text: string; replace?: () => void; shown?: boolean }>({ text: '' });
  const [pane, setPane] = useState<Pane>('figure');
  const [collapsed, setCollapsed] = useState(false);
  const [built, setBuiltRaw] = useState<{ id: string; b: Built | null } | null>(null);
  const { set, setPending, pending } = hold;
  // The session's data, not its passing state: `busy` flips with every worker request (the Sweep's own lanes among
  // them), and a new `x` each time would draw the preview again and ask again, without end.
  const xRef = useRef(x);
  xRef.current = x;
  const facts = [x.phase, x.logs, x.result, x.adc, x.edit, x.pairKey, x.candidate] as const;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  // K26b (BL596): the theory's figures need no log, so they are offered before any is open.
  const entries = useMemo(() => (xRef.current.phase === 'ready' ? sourceFacts(xRef.current, sources, adcAll) : [THEORY_ENTRY]), [...facts, sources, adcAll]);
  const refs = useMemo(() => entries.map((e) => e.ref), [entries]);
  const stRef = useRef(hold.st);
  stRef.current = hold.st;

  // The first doc: the kept settings (figures matched to the sources open now), else the shared page setup.
  useEffect(() => {
    if (stRef.current) return;
    const kept = loadKept(READ);
    if (kept) {
      const k = keptDoc(kept, refs);
      set((c) => c ?? { doc: k.doc, history: emptyHistory<ExportDoc>() });
      if (k.unmatched.length) setNote({ text: t('inl.xt.keptUnmatched', { n: k.unmatched.length }) });
    } else set((c) => c ?? { doc: emptyDoc(loadSetup()), history: emptyHistory<ExportDoc>() });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [set]);

  // Figures whose source was not open when they were read find it by kind and name once it is (no undo entry).
  useEffect(() => {
    if (!refs.length) return;
    set((c) => {
      if (!c) return c;
      const m = matchFigures(c.doc.figures, refs);
      return m.figures.every((f, i) => f === c.doc.figures[i]) ? c : { ...c, doc: { ...c.doc, figures: m.figures } };
    });
  }, [refs, set]);

  // K28 (BL711): their markers by time follow the logs' time corrections (no undo entry: the correction has its own).
  const figs = hold.st?.doc.figures;
  useEffect(() => {
    set((c) => {
      const figures = c && figuresOnTimes(c.doc.figures, x.edit, x.logs?.logs ?? []);
      return !c || figures === c.doc.figures ? c : { ...c, doc: { ...c.doc, figures } };
    });
  }, [figs, x.edit, x.logs, set]);

  // K19b (BL494): a link's figures whose source was not open yet (a pair not yet accepted, a log not yet opened) join
  // the list when it opens, after the others (no undo entry, as the kept figures matched again above).
  const linkRest = useRef<FigLink | null>(null);
  useEffect(() => {
    const rest = linkRest.current;
    if (!rest || !refs.length) return;
    const l = resolveFigLink(rest, refs, autoNameWith(t));
    if (l.missed === rest.sources.length) return;
    linkRest.current = l.rest;
    const r = readExport(l.raw, READ);
    if (!r) return;
    set((c) => {
      if (!c) return c;
      let doc = c.doc;
      for (const f of r.doc.figures) {
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id: _id, ...fig } = f;
        doc = applyEdit(doc, { kind: 'add', figure: fig });
      }
      return { ...c, doc: { ...doc, selected: c.doc.selected } };
    });
    setNote({ text: t('inl.xt.figLinkLate', { n: r.doc.figures.length }) });
  }, [refs, set, t]);

  // A session's `export`, read when its sources are open: one undo entry.
  useEffect(() => {
    if (!pending || x.phase !== 'ready') return;
    // K19b: a link's figures wait for the sources' list (not yet made in the first render once ready).
    if (pending.link && !refs.length) return;
    setPending(null);
    // K19b (BL494): a link's figures, put on the sources open now (those whose source is not open are counted).
    if (pending.bad !== undefined) {
      setNote({ text: t('inl.xt.figLinkBad', { why: pending.bad }) });
      return;
    }
    if (pending.link) {
      const l = resolveFigLink(pending.link, refs, autoNameWith(t));
      linkRest.current = l.rest;
      const r = readExport(l.raw, READ);
      if (!r) return;
      set((c) => ({ doc: r.doc, history: c ? record(c.history, c.doc, t('inl.xt.undo.figLink')) : emptyHistory<ExportDoc>() }));
      setNote({ text: `${t('inl.xt.figLinkRead', { n: r.doc.figures.length })}${l.missed ? ` ${t('inl.xt.figLinkMissed', { n: l.missed })}` : ''}` });
      return;
    }
    const r = readExport(pending.raw, READ);
    if (!r) {
      setNote({ text: t('inl.xt.sessionBad') });
      return;
    }
    const doc = { ...r.doc, figures: matchFigures(r.doc.figures, refs).figures };
    set((c) => ({ doc, history: c ? record(c.history, c.doc, t('inl.exp.undo.session')) : emptyHistory<ExportDoc>() }));
    setNote({ text: r.dropped.length ? `${t('inl.xt.sessionRead')} ${t('inl.xt.sessionDropped', { parts: r.dropped.join(', ') })}` : t('inl.xt.sessionRead') });
  }, [pending, x.phase, refs, set, setPending, t]);

  // Kept on each change (look, files, presets, the figure list by source name); the page setup shared (D54).
  const doc = hold.st?.doc;
  const lastSetup = useRef(doc?.look.setup);
  const unkept = useRef<ExportDoc | null>(null);
  useEffect(() => {
    if (!doc) return;
    unkept.current = doc;
    const timer = window.setTimeout(() => {
      saveKept(doc, READ);
      unkept.current = null;
    }, 300);
    if (lastSetup.current && !sameSetup(lastSetup.current, doc.look.setup)) saveSetup(doc.look.setup);
    lastSetup.current = doc.look.setup;
    return () => window.clearTimeout(timer);
  }, [doc]);
  // A change not yet kept when the tab closes is kept then.
  useEffect(
    () => () => {
      if (unkept.current) saveKept(unkept.current, READ);
    },
    [],
  );

  const edit = useCallback(
    (e: ExportEdit, o: EditOpts = {}) => {
      setNote({ text: '' });
      set((cur) => {
        if (!cur) return cur;
        let next = applyEdit(cur.doc, e);
        for (const a of o.also ?? []) next = applyEdit(next, a);
        if (next === cur.doc) return cur;
        return { doc: next, history: NOT_UNDONE.has(e.kind) ? cur.history : record(cur.history, cur.doc, o.label ?? editLabel(e, cur.doc, t), o.merge) };
      });
    },
    [set, t],
  );
  const step = useCallback(
    (back: boolean) => {
      const cur = stRef.current;
      if (!cur) return;
      const r = back ? undo(cur.history, cur.doc) : redo(cur.history, cur.doc);
      if (!r) return;
      set({ doc: r.state, history: r.history });
      setNote({ text: t(back ? 'inl.xt.undone' : 'inl.xt.redone', { label: r.label }) });
    },
    [set, t],
  );
  // Ctrl+Z, Ctrl+Shift+Z and Ctrl+Y on the Export tab's own stack (the Analyser's handler returns while it shows);
  // E5c: Ctrl+S saves the chosen figure (also from a field: the browser's own Save page is never wanted here).
  const saveRef = useRef<() => void>(() => undefined);
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (!exportShown() || !(e.ctrlKey || e.metaKey) || e.altKey || e.defaultPrevented) return;
      const k = e.key.toLowerCase();
      if (k === 's' && !e.shiftKey) {
        e.preventDefault();
        saveRef.current();
        return;
      }
      if (textField(e.target)) return;
      if (k === 'z') step(!e.shiftKey);
      else if (k === 'y') step(false);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [step]);

  // K23: the ADC figures follow the codes the page's charts show.
  const adcViews = useSyncExternalStore(subscribeViews, adcViewsKey0, adcViewsKey0);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const env = useMemo<FigureEnv>(() => ({ x: xRef.current, sources, adc: adcAll, t }), [...facts, sources, adcAll, t, adcViews]);
  const label = useCallback((r: SourceRef) => (r.kind === 'sweep' ? t('inl.xt.sweep') : r.kind === 'settling' ? t('inl.xt.settlingOf', { name: r.name }) : r.kind === 'theory' ? t('inl.xt.theory') : r.name), [t]);
  // The Sweep's figure is "Sweep", a settling chart's "<log> · Settling", any other "<source> · <chart>".
  const autoName = useMemo(() => autoNameWith(t), [t]);
  const target = useMemo(() => shownTarget(entries, shown), [entries, shown]);
  const fig = doc ? figureOf(doc, doc.selected) : undefined;
  const showSheet = sheet && !!doc?.figures.length;
  const figId = fig?.id ?? null;
  const onBuilt = useCallback((b: Built | null) => setBuiltRaw({ id: figId ?? '', b }), [figId]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const session = useMemo(() => sessionStem(xRef.current), [...facts]);
  const se = useMemo(() => (doc ? { doc, env, t, session } : null), [doc, env, t, session]);
  const out = useOutputs(se);
  saveRef.current = () => out.save('save');
  const copy = target ? shownCopy(link.getViews(), x.edit.plots, target.kind, shown.source ?? '', shown.pick) : null;
  // A chart button's ask (FigureButton.tsx), taken once the doc and the chart's source are there.
  const ready = !!doc && !!target;
  useEffect(() => {
    if (ready && link.takeShownAsk()) addShown();
  });
  // K19b (BL490): a note waiting to be placed by a click on the preview (off when another figure is chosen).
  const [placing, setPlacing] = useState<'textbox' | 'arrow' | null>(null);
  useEffect(() => setPlacing(null), [figId]);
  const donePlacing = useCallback(() => setPlacing(null), []);
  const onNotes = useCallback(
    (notes: readonly InlNote[], how: 'move' | 'add') => {
      const f = stRef.current && figureOf(stRef.current.doc, figId);
      if (!f) return;
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id: _id, name: _name, ...rest } = f;
      edit({ kind: 'replace', id: f.id, figure: { ...rest, notes } }, { label: t(how === 'add' ? 'inl.xt.undo.notePlace' : 'inl.xt.undo.noteMove', { name: f.name }) });
    },
    [edit, figId, t],
  );
  if (!doc || !hold.st) return null;
  const history = hold.st.history;

  const fresh = (entry: SourceEntry, kind: string) => ({ name: autoName(entry.ref, kind), kind, source: entry.ref, options: defaultOptions(kind, entry.facts.pair), code: null, view: FIT_VIEW, looks: {}, notes: [], title: '', labels: {}, legend: null, size: null, inBatch: true });
  const add = (entry: SourceEntry, kind: string, from?: ShownCopy) => {
    const like = figureLike(doc, kind, entry.ref);
    if (like) {
      edit({ kind: 'select', id: like.id });
      if (from) {
        // E6: from the Analyser's chart, Replace takes the Analyser's view, looks, legend place, notes and code.
        // eslint-disable-next-line @typescript-eslint/no-unused-vars
        const { id, name: _n, ...rest } = like;
        setNote({ text: t('inl.xt.likeShown', { name: like.name }), replace: () => edit({ kind: 'replace', id, figure: { ...rest, ...from } }), shown: true });
        return;
      }
      // D84: the figure there is chosen; Replace makes it new (its looks, ranges and texts go, one undo entry).
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { name: _n, ...f } = fresh(entry, kind);
      setNote({ text: t('inl.xt.like', { name: like.name }), replace: () => edit({ kind: 'replace', id: like.id, figure: { ...f, inBatch: like.inBatch } }) });
      return;
    }
    if (doc.figures.length >= EXPORT_LIMITS.figures) {
      setNote({ text: t('inl.xt.fullList', { n: EXPORT_LIMITS.figures }) });
      return;
    }
    edit({ kind: 'add', figure: { ...fresh(entry, kind), ...from } });
  };
  function addShown() {
    if (!target || !copy) return;
    // K26b (BL597): the pair's Drift model shown with P and N beside (DriftBox.tsx) is added as that one figure.
    const pn = target.kind === 'model' && !!document.querySelector('[data-testid=inl-drift-pn]') && kindsFor(target.entry.facts).some((q) => q.kind === 'model-pn' && q.available);
    const kind = pn ? 'model-pn' : target.kind;
    // K26b (BL592): the Analyser's Show ▾ choices of K7p (the weighted polynomial, the bounds, …) come along.
    // K27b (BL599): and a comparison chart's guides and limit.
    const options = { ...defaultOptions(kind, target.entry.facts.pair), ...archOptions(kind, x.edit.stages.arch), ...shownGuides(kind, chartsNow(), limitsOf(x.edit.stages)) };
    add(target.entry, kind, { ...copy, options });
  }
  const others = fig && !fig.parts ? entries.filter((e) => e.ref.kind === fig.source.kind && keyOf(e.ref) !== keyOf(fig.source)).map((e) => e.ref) : [];
  const setSource = (ref: SourceRef) => {
    if (!fig) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, name, ...rest } = fig;
    edit({ kind: 'replace', id, figure: { ...rest, source: ref } });
  };
  // K27b (BL593): a combined figure's sources, each once.
  const sourceName = (f: ExportFigure) => [...new Set(partsOf(f).map((p) => label(p.source)))].join(' · ');
  // K18b (BL498): a figure whose source is no longer in the session (its log closed) is marked in the list.
  const gone = (f: ExportFigure) => partsOf(f).some((p) => !entries.some((e) => keyOf(e.ref) === keyOf(p.source)));
  const onCombine = (a: ExportFigure, b: ExportFigure) => {
    if (doc.figures.length >= EXPORT_LIMITS.figures) setNote({ text: t('inl.xt.fullList', { n: EXPORT_LIMITS.figures }) });
    else edit({ kind: 'add', figure: combined(a, b, t), at: Math.max(doc.figures.indexOf(a), doc.figures.indexOf(b)) + 1 });
  };
  const start = target ? keyOf(target.entry.ref) : null;
  const shownBtn = (
    <button type="button" className={tb.btn} onClick={addShown} disabled={!target} title={target ? t('inl.xt.addShown') : t('inl.xt.addShownNone')} aria-label={t('inl.xt.addShownShort')} data-testid="inl-xt-add-shown">
      <IconLayers />
      <span className={tb.wideText}>{t('inl.xt.addShownShort')}</span>
    </button>
  );
  const empty = (
    <div className={css.emptyList} data-testid="inl-xt-empty">
      <p>{t('inl.xt.none')}</p>
      <p className={ps.muted}>{entries.some((e) => e.ref.kind !== 'theory') ? t('inl.xt.noneHint') : entries.length ? t('inl.xt.noDataTheory') : t('inl.xt.noData')}</p>
      {entries.length > 0 && (
        <div className={css.emptyActions}>
          <button type="button" className={css.chip} onClick={() => document.querySelector<HTMLElement>('[data-testid=inl-xt-add]')?.click()} data-testid="inl-xt-empty-add">
            {t('inl.xt.add')}
          </button>
          <button type="button" className={css.chip} onClick={addShown} disabled={!target} title={target ? undefined : t('inl.xt.addShownNone')} data-testid="inl-xt-empty-shown">
            {t('inl.xt.addShown')}
          </button>
        </div>
      )}
    </div>
  );
  const uLabel = undoLabel(history);
  const rLabel = redoLabel(history);
  const builtNow = built && built.id === figId ? built.b : null;
  const onTabKey = (e: React.KeyboardEvent<HTMLDivElement>) => {
    const i = PANES.indexOf(pane);
    const n = PANES.length;
    const j = e.key === 'ArrowRight' ? (i + 1) % n : e.key === 'ArrowLeft' ? (i + n - 1) % n : e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    setPane(PANES[j]);
    e.currentTarget.querySelectorAll<HTMLElement>('[role=tab]')[j]?.focus();
  };
  const settings = collapsed ? (
    <InspectorFrame collapsed onToggle={() => setCollapsed(false)} label={t('inl.xt.settings')} hideLabel={t('inl.xt.hideSettings')} openIcon={<span aria-hidden="true">‹</span>} hideIcon={null} />
  ) : (
    <section className={css.right} aria-label={t('inl.xt.settings')} data-testid="inl-xt-right" data-pane={pane}>
      <div className={s.rHead}>
        <div className={s.rTabs} role="tablist" aria-label={t('inl.xt.settingsTabs')} onKeyDown={onTabKey} data-testid="inl-xt-tabs">
          {PANES.map((k) => (
            <button key={k} type="button" role="tab" id={`inl-xt-tab-${k}`} aria-selected={pane === k} aria-controls="inl-xt-settings-panel" tabIndex={pane === k ? 0 : -1} className={s.rTab} onClick={() => setPane(k)} data-testid={`inl-xt-tab-${k}`}>
              {t(`inl.xt.tab.${k}`)}
            </button>
          ))}
        </div>
      </div>
      <div className={s.rPanel} id="inl-xt-settings-panel" role="tabpanel" aria-labelledby={`inl-xt-tab-${pane}`}>
        <InspectorFrame
          collapsed={false}
          onToggle={() => setCollapsed(true)}
          label={t('inl.xt.settings')}
          hideLabel={t('inl.xt.hideSettings')}
          head={pane === 'figure' ? { kind: t('inl.xt.tab.figure'), name: fig?.name ?? '', colour: null } : pane === 'look' ? { kind: t('inl.xt.tab.look'), name: t('inl.xt.lookOfAll'), colour: null } : { kind: t('inl.xt.tab.files'), name: t('inl.xt.filesOfAll'), colour: null }}
          openIcon={null}
          hideIcon={<span aria-hidden="true">›</span>}
          testIds={{ frame: 'inl-xt-settings', title: 'inl-xt-settings-title', hide: 'inl-xt-settings-hide' }}
          target={pane}
        >
          {pane === 'figure' ? (
            fig ? (
              <FigurePanel key={fig.id} x={x} fig={fig} look={doc.look} entries={entries} built={builtNow} label={label} autoName={autoName} edit={edit} placing={placing} onPlace={setPlacing} noLimit={!limitSet(limitsOf(x.edit.stages), 'inl')} pageRanges={pageCodes(fig, adcAll)} />
            ) : (
              <p className={`${ps.muted} ${css.pick}`}>{t('inl.xt.pickFigure')}</p>
            )
          ) : pane === 'look' ? (
            <LookPanel doc={doc} fig={fig} built={builtNow} references={references} edit={edit} />
          ) : (
            <FilesPanel doc={doc} fig={fig} session={session} edit={edit} />
          )}
        </InspectorFrame>
      </div>
    </section>
  );

  return (
    <div className={css.tab} data-testid="inl-xt" data-figures={doc.figures.length} data-collapsed={collapsed ? 'true' : 'false'} data-sel-kind={fig?.kind} data-sel-source={fig?.source.id} data-sel-code={fig?.code ?? undefined} data-sel-view={fig ? JSON.stringify(fig.view.panels) : undefined} data-sel-looks={fig ? JSON.stringify(fig.looks) : undefined} data-sel-notes={fig?.notes.length} data-sel-legend={fig?.legend ? JSON.stringify(fig.legend.place) : undefined}>
      <div className={s.toolbarRow} role="toolbar" aria-label={t('inl.xt.toolbar')} data-testid="inl-xt-toolbar">
        <div className={tb.wrap}>
          <div className={tb.bar}>
            <div className={tb.group} role="group" aria-label={t('inl.xt.add')}>
              <ToolbarMenu kind="dialog" label={t('inl.xt.add')} icon={<IconPlus />} text={t('inl.xt.add')} testId="inl-xt-add">
                <AddPanel entries={entries} start={start} label={label} onAdd={add} />
              </ToolbarMenu>
              {shownBtn}
            </div>
            <OutTools out={out} doc={doc} fig={fig} />
            {/* A phone's second line starts here (D81). */}
            <span className={css.lineBreak} aria-hidden="true" />
            <div className={tb.group} role="group" aria-label={t('inl.xt.zoom')}>
              <button type="button" className={`${tb.btn} ${zoom === 'fit' ? tb.on : ''}`} aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')} disabled={mode !== 'figure' || showSheet} title={t('inl.xt.fitTip')} data-testid="inl-xt-fit">
                {t('inl.xt.fit')}
              </button>
              <button type="button" className={`${tb.btn} ${zoom === 'full' ? tb.on : ''}`} aria-pressed={zoom === 'full'} onClick={() => setZoom('full')} disabled={mode !== 'figure' || showSheet} title={t('inl.xt.fullTip')} data-testid="inl-xt-full">
                {t('inl.xt.full')}
              </button>
              <button
                type="button"
                ref={sheetBtn}
                className={`${tb.btn} ${sheet ? tb.on : ''}`}
                aria-pressed={sheet}
                onClick={() => setSheet((v) => !v)}
                disabled={!doc.figures.length}
                title={t('inl.xt.sheetTip')}
                data-testid="inl-xt-sheet"
              >
                {t('inl.xt.sheet')}
              </button>
              <ToolbarMenu label={t('inl.xt.modeTip')} text={t(`inl.xt.mode.${mode}`)} value={mode} testId="inl-xt-mode">
                {MODES.map((m) => (
                  <MenuItem key={m} role="menuitemradio" checked={mode === m} onSelect={() => setMode(m)} value={m} testId={`inl-xt-mode-${m}`}>
                    {t(`inl.xt.mode.${m}`)}
                  </MenuItem>
                ))}
              </ToolbarMenu>
            </div>
            <div className={`${tb.group} ${css.endGroup}`} role="group" aria-label={t('inl.xt.history')}>
              <button type="button" className={tb.btn} onClick={() => step(true)} disabled={!canUndo(history)} title={uLabel ? t('inl.xt.undoTip', { label: uLabel }) : t('inl.xt.undoNone')} aria-label={uLabel ? t('inl.xt.undoTip', { label: uLabel }) : t('inl.xt.undo')} data-testid="inl-xt-undo" data-label={uLabel ?? ''}>
                <IconUndo />
              </button>
              <button type="button" className={tb.btn} onClick={() => step(false)} disabled={!canRedo(history)} title={rLabel ? t('inl.xt.redoTip', { label: rLabel }) : t('inl.xt.redoNone')} aria-label={rLabel ? t('inl.xt.redoTip', { label: rLabel }) : t('inl.xt.redo')} data-testid="inl-xt-redo" data-label={rLabel ?? ''}>
                <IconRedo />
              </button>
            </div>
          </div>
        </div>
      </div>
      <OutRow out={out} />
      <div className={css.body}>
        <section className={css.left} aria-labelledby="inl-xt-figures-title" data-testid="inl-xt-left">
          <div className={s.rHead}>
            <h3 id="inl-xt-figures-title" className={css.paneTitle}>{t('inl.xt.figures')}</h3>
            <span className={css.count}>{doc.figures.length}</span>
          </div>
          <div className={`${s.column} ${css.leftBody}`}>
            {note.text && (
              <p className={css.note} role="status" data-testid="inl-xt-note">
                {note.text}
                {note.replace && (
                  <button type="button" className={css.chip} onClick={note.replace} data-testid="inl-xt-replace">
                    {t(note.shown ? 'inl.xt.replaceShown' : 'inl.xt.replace')}
                  </button>
                )}
              </p>
            )}
            <FiguresPanel doc={doc} edit={edit} sourceName={sourceName} gone={gone} dataRows={<DataRows entries={entries} x={x} sources={sources} adc={adcAll} label={label} say={out.say} se={se} />} onCombine={onCombine} empty={empty} />
          </div>
        </section>
        <div className={css.stage}>
          {doc.figures.length > 0 && (
            <div className={css.picker}>
              <label className={css.pickerField}>
                <span>{t('inl.xt.picker')}</span>
                <PlSelect value={doc.selected ?? ''} options={doc.figures.map((f) => [f.id, f.name] as const)} onChange={(id) => edit({ kind: 'select', id })} ariaLabel={t('inl.xt.picker')} testId="inl-xt-picker" />
              </label>
              <span className={css.count}>{t('inl.xt.pickerCount', { n: doc.figures.filter((f) => f.inBatch).length, of: doc.figures.length })}</span>
            </div>
          )}
          <Preview figure={fig} look={doc.look} env={env} zoom={zoom} others={others} onSource={setSource} onBuilt={onBuilt} dpi={doc.files.dpi} hidden={mode !== 'figure' || showSheet} onNotes={onNotes} placing={mode === 'figure' && !showSheet ? placing : null} onPlaced={donePlacing} newText={t('inl.xt.f.noteNew')} />
          {mode !== 'figure' && !showSheet && <CodeView format={mode} fig={fig} doc={doc} env={env} session={session} say={out.say} />}
          {showSheet && (
            <ContactSheet
              figures={doc.figures}
              look={doc.look}
              env={env}
              selected={doc.selected}
              onPick={(id) => {
                edit({ kind: 'select', id });
                setSheet(false);
                setMode('figure');
                sheetBtn.current?.focus();
              }}
              onClose={() => {
                setSheet(false);
                sheetBtn.current?.focus();
              }}
            />
          )}
        </div>
        {settings}
      </div>
    </div>
  );
}
