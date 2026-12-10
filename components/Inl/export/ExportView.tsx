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
 *
 * E6 (D84): "Add the chart shown in the Analyser" and the Analyser's chart button (FigureButton.tsx `askShown`, taken
 * here once the doc is there, through ExportTab.tsx' `link`) copy the chart's view, trace looks (`styleOf`), legend place, notes and code into the new
 * figure (`shownCopy`); a like figure already in the list is selected instead, its note offering "Replace with the
 * Analyser's view" (`inl-xt-replace`). Save ▾ (SaveMenu.tsx) and Data and documents (DataDocs.tsx) save files until
 * E5c's Files. The root's `data-sel-*` name the selected figure's kind, source, view, looks and notes (the harness).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import '../../../lib/ui/i18nRegister/inlExportTab';
import { CATALOG, defaultOptions, kindsFor } from '../../../lib/inl/exportTab/catalog';
import { styleOf, type PlotsState } from '../../../lib/inl/plot/plotState';
import { chartKey } from '../../../lib/inl/plot/view';
import { applyEdit, DEFAULT_LEGEND, editLabel, emptyDoc, EXPORT_LIMITS, figureLike, figureOf, FIT_VIEW, NOT_UNDONE, PAIR_ID, type ExportDoc, type ExportEdit, type ExportFigure, type SourceRef } from '../../../lib/inl/exportTab/doc';
import { emptyHistory, record } from '../../../lib/inl/exportTab/history';
import { viewPrefs } from '../../../lib/inl/memory/prefs';
import { loadSetup } from '../../../lib/plotter/exportPresets';
import { useI18n } from '../../../lib/ui/i18n';
import { IconPlus } from '../../Plotter/PlotterIcons';
import PlSelect from '../../Plotter/PlSelect';
import ToolbarMenu, { useCloseMenu } from '../../Plotter/ToolbarMenu';
import tb from '../../../styles/PlotterToolbar.module.css';
import s from '../../../styles/InlShell.module.css';
import ps from '../../../styles/InlPanels.module.css';
import css from '../../../styles/InlExportTab.module.css';
import type { AnalyserLink, ExportTabProps } from '../ExportTab';
import { figureOf as slotFigure } from '../figureRegistry';
import { IconLayers } from '../InlIcons';
import { PAIR_SOURCE } from '../resultSources';
import DataDocs from './DataDocs';
import FiguresPanel from './FiguresPanel';
import type { FigureEnv } from './figureInput';
import type { Made } from './SaveMenu';
import { sourceFacts, type SourceEntry } from './inputs/facts';
import Preview, { type Zoom } from './Preview';
import SaveMenu from './SaveMenu';

/** What a figure copies of the Analyser's chart (D84). */
type ShownCopy = Pick<ExportFigure, 'view' | 'looks' | 'notes' | 'legend' | 'code'>;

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

const keyOf = (r: Pick<SourceRef, 'kind' | 'id'>) => `${r.kind}:${r.id}`;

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
  const want = shown.adc ? (slotFigure('adc')?.name.endsWith('_transition_levels') ? 'adc-trans' : 'adc-hist') : typeof pref === 'string' ? pref : undefined;
  const kind = ok(want) ? want! : [shown.adc ? 'adc-trans' : 'inl'].find(ok);
  return kind ? { entry, kind } : null;
}

function AddPanel({ entries, start, label, onAdd }: { entries: readonly SourceEntry[]; start: string | null; label(r: SourceRef): string; onAdd(e: SourceEntry, kind: string): void }) {
  const { t } = useI18n();
  const close = useCloseMenu();
  const [key, setKey] = useState(() => (start && entries.some((e) => keyOf(e.ref) === start) ? start : entries[0] ? keyOf(entries[0].ref) : ''));
  const entry = entries.find((e) => keyOf(e.ref) === key);
  if (!entry) return <p className={`${ps.muted} ${css.addPanel}`}>{t('inl.xt.noData')}</p>;
  const kinds = kindsFor(entry.facts).filter((k) => k.group !== 'data');
  const groups = [...new Set(kinds.map((k) => k.group))];
  return (
    <div className={css.addPanel} data-testid="inl-xt-add-panel" data-source={key}>
      <label className={css.addField}>
        <span>{t('inl.xt.source')}</span>
        <PlSelect value={key} options={entries.map((e) => [keyOf(e.ref), label(e.ref)] as const)} onChange={setKey} ariaLabel={t('inl.xt.source')} testId="inl-xt-add-source" />
      </label>
      {groups.map((g) => (
        <div key={g} className={css.addGroup} role="group" aria-labelledby={`inl-xt-g-${g}`}>
          <h4 id={`inl-xt-g-${g}`} className={css.addHead}>{t(`inl.xt.group.${g}`)}</h4>
          {kinds
            .filter((k) => k.group === g)
            .map((k) => (
              <button
                key={k.kind}
                type="button"
                className={css.kindBtn}
                disabled={!k.available}
                aria-describedby={k.reason ? `inl-xt-why-${k.kind}` : undefined}
                onClick={() => {
                  onAdd(entry, k.kind);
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

export default function ExportView({ hold, x, sources, adcAll, shown, link }: ExportTabProps & { link: AnalyserLink }) {
  const { t } = useI18n();
  const [zoom, setZoom] = useState<Zoom>('fit');
  const [note, setNoteState] = useState<{ text: string; replace?: () => void }>({ text: '' });
  const setNote = (text: string, replace?: () => void) => setNoteState({ text, replace });
  // What the preview drew last (its Sweep lanes included), for Save ▾.
  const [drawn, setDrawn] = useState<Made | null>(null);
  const { set } = hold;
  useEffect(() => {
    set((c) => c ?? { doc: emptyDoc(loadSetup()), history: emptyHistory<ExportDoc>() });
  }, [set]);
  const edit = useCallback(
    (e: ExportEdit) => {
      setNoteState({ text: '' });
      set((cur) => {
        if (!cur) return cur;
        const next = applyEdit(cur.doc, e);
        if (next === cur.doc) return cur;
        return { doc: next, history: NOT_UNDONE.has(e.kind) ? cur.history : record(cur.history, cur.doc, editLabel(e, cur.doc, t)) };
      });
    },
    [set, t],
  );
  const entries = useMemo(() => (x.phase === 'ready' ? sourceFacts(x, sources, adcAll) : []), [x, sources, adcAll]);
  const env = useMemo<FigureEnv>(() => ({ x, sources, adc: adcAll, t }), [x, sources, adcAll, t]);
  const label = useCallback((r: SourceRef) => (r.kind === 'sweep' ? t('inl.xt.sweep') : r.kind === 'settling' ? t('inl.xt.settlingOf', { name: r.name }) : r.name), [t]);
  const target = useMemo(() => shownTarget(entries, shown), [entries, shown]);
  const doc = hold.st?.doc;
  const copy = target ? shownCopy(link.getViews(), x.edit.plots, target.kind, shown.source ?? '', shown.pick) : null;
  // A chart button's ask, taken once the doc and the chart's source are there.
  const ready = !!doc && !!target;
  useEffect(() => {
    if (ready && link.takeShownAsk()) addShown();
  });
  if (!doc) return null;

  const add = (entry: SourceEntry, kind: string, from?: ShownCopy) => {
    const like = figureLike(doc, kind, entry.ref);
    if (like) {
      edit({ kind: 'select', id: like.id });
      // eslint-disable-next-line @typescript-eslint/no-unused-vars
      const { id, name, ...rest } = like;
      const replace = from ? () => edit({ kind: 'replace', id, figure: { ...rest, ...from } }) : undefined;
      setNote(t(from ? 'inl.xt.likeShown' : 'inl.xt.like', { name: like.name }), replace);
      return;
    }
    if (doc.figures.length >= EXPORT_LIMITS.figures) {
      setNote(t('inl.xt.fullList', { n: EXPORT_LIMITS.figures }));
      return;
    }
    // The Sweep's figure is "Sweep", a settling chart's "<log> · Settling", any other "<source> · <chart>".
    const name = entry.ref.kind === 'sweep' ? t('inl.xt.kind.sweep') : `${entry.ref.name} · ${t(`inl.xt.kind.${kind}`)}`;
    edit({ kind: 'add', figure: { name, kind, source: entry.ref, options: defaultOptions(kind, entry.facts.pair), code: null, view: FIT_VIEW, looks: {}, notes: [], legend: null, ...from, title: '', labels: {}, size: null, inBatch: true } });
  };
  function addShown() {
    if (target && copy) add(target.entry, target.kind, copy);
  }
  const fig = figureOf(doc, doc.selected);
  const others = fig ? entries.filter((e) => e.ref.kind === fig.source.kind && keyOf(e.ref) !== keyOf(fig.source)).map((e) => e.ref) : [];
  const setSource = (ref: SourceRef) => {
    if (!fig) return;
    // eslint-disable-next-line @typescript-eslint/no-unused-vars
    const { id, name, ...rest } = fig;
    edit({ kind: 'replace', id, figure: { ...rest, source: ref } });
  };
  const sourceName = (f: ExportFigure) => label(f.source);
  // The data and document items any source at hand gives (saved from here in E5c).
  const data = CATALOG.filter((k) => k.formats === 'file').map((k) => ({ kind: k.kind, ext: k.ext ?? '', available: entries.some((e) => kindsFor(e.facts).some((q) => q.kind === k.kind && q.available)) }));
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
      <p className={ps.muted}>{entries.length ? t('inl.xt.noneHint') : t('inl.xt.noData')}</p>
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

  return (
    <div className={css.tab} data-testid="inl-xt" data-figures={doc.figures.length} data-sel-kind={fig?.kind} data-sel-source={fig?.source.id} data-sel-code={fig?.code ?? undefined} data-sel-view={fig ? JSON.stringify(fig.view.panels) : undefined} data-sel-looks={fig ? JSON.stringify(fig.looks) : undefined} data-sel-notes={fig?.notes.length} data-sel-legend={fig?.legend ? JSON.stringify(fig.legend.place) : undefined}>
      <div className={s.toolbarRow} role="toolbar" aria-label={t('inl.xt.toolbar')} data-testid="inl-xt-toolbar">
        <div className={tb.wrap}>
          <div className={tb.bar}>
            <div className={tb.group} role="group" aria-label={t('inl.xt.add')}>
              <ToolbarMenu kind="dialog" label={t('inl.xt.add')} icon={<IconPlus />} text={t('inl.xt.add')} testId="inl-xt-add">
                <AddPanel entries={entries} start={start} label={label} onAdd={add} />
              </ToolbarMenu>
              {shownBtn}
            </div>
            <div className={tb.group} role="group" aria-label={t('inl.xt.save')}>
              <SaveMenu run={link.exportRun} figure={fig} look={doc.look} files={doc.files} env={env} made={drawn && fig && drawn.figure === fig ? drawn : null} />
            </div>
            <div className={tb.group} role="group" aria-label={t('inl.xt.zoom')}>
              <button type="button" className={`${tb.btn} ${zoom === 'fit' ? tb.on : ''}`} aria-pressed={zoom === 'fit'} onClick={() => setZoom('fit')} title={t('inl.xt.fitTip')} data-testid="inl-xt-fit">
                {t('inl.xt.fit')}
              </button>
              <button type="button" className={`${tb.btn} ${zoom === 'full' ? tb.on : ''}`} aria-pressed={zoom === 'full'} onClick={() => setZoom('full')} title={t('inl.xt.fullTip')} data-testid="inl-xt-full">
                {t('inl.xt.full')}
              </button>
            </div>
          </div>
        </div>
      </div>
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
                    {t('inl.xt.replaceShown')}
                  </button>
                )}
              </p>
            )}
            <FiguresPanel doc={doc} edit={edit} sourceName={sourceName} data={<DataDocs run={link.exportRun} x={x} sources={sources} adcAll={adcAll} entries={entries} label={label} start={start} kinds={data} />} empty={empty} />
          </div>
        </section>
        <div className={css.stage}>
          <Preview figure={fig} look={doc.look} env={env} zoom={zoom} others={others} onSource={setSource} onMade={setDrawn} />
        </div>
      </div>
    </div>
  );
}
