/**
 * P5b (D52, D53): the Inspector's section **Trace** (`inl-trace-inspector`, `data-trace`, `data-scope`), the part `look`
 * loaded on first use (InlInspector.tsx' `TraceSection`). It shows the trace plotLooks.ts' `openTrace` named (the log's
 * swatch in Logs, the legend popover's "More…", a double-click on a legend name, "Properties…" in Traces ▾) and only the
 * looks its kind draws: colour (the plotter's ColorSwatchPicker: swatches, the native picker, a typed hex), line width
 * and style (`line`, `guide`), markers and their size (`line`, `points`), opacity, the name in the legend, shown in this
 * chart (from a chart), reset. A log's trace (`log:<id>`) is the log's look in every chart (its colour in
 * `edit.colours`, the rest under the looks' kind `*`), or "Only in this chart" (the chart's kind) when opened from one;
 * a chart's own trace is per chart kind. Each change is one undo entry through P5a's setters (plotState.ts); numbers
 * and the colour are committed after `COLOUR_MS` of quiet or when the field is left, and a value that changes nothing
 * makes no entry.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlLooks2';
import { LINE_STYLES, LOOK_MARKER_SIZE, LOOK_RANGE, MARKER_SHAPES, type TraceStyle } from '../../lib/inl/plot/frame';
import { ALL_KINDS, EMPTY_PLOTS, type PlotChange, type PlotsState } from '../../lib/inl/plot/plotState';
import { resetTrace, setDash, setLabel, setMarker, setMarkerSize, setOpacity, setWidth } from '../../lib/inl/plot/lookSetters';
import type { LineStyle, MarkerShape } from '../../lib/plotter/types';
import ColorSwatchPicker from '../Plotter/ColorSwatchPicker';
import { closeTrace, colourTrace, COLOUR_MS, getLooks, hideTrace, kindTraces, sendLook, shownTrace, traceHidden, useKindLook, useShownTraces, type TraceTarget } from './plotLooks';
import { logColour, logName } from './logLook';
import type { InlSession } from './useInlSession';
import ps from '../../styles/InlPanels.module.css';
import s from '../../styles/InlSettings.module.css';

export { LegendPopover } from './LegendPopover';
export { TracesRows } from './TracesRows';

type Words = ReturnType<typeof useI18n>['t'];
const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

/** A chart kind's name in the page's words (its tab in the strip or More ▾). */
function chartName(t: Words, kind: string): string {
  const keys = kind.startsWith('adc-') ? [`inl.adc.tab.${kind.slice(4)}`] : [`inl.res.tab.${kind}`, `inl.cmp.tab.${kind}`, `inl.arch.tab.${kind}`, `inl.drift.tab.${kind}`];
  for (const k of keys) {
    const v = t(k);
    if (v !== k) return v;
  }
  return kind;
}

/** Whether a style sets a look (more than hidden or shown). */
const hasLook = (st: TraceStyle | undefined): boolean => !!st && Object.keys(st).some((k) => k !== 'hidden' && k !== 'shown' && st[k as keyof TraceStyle] !== undefined);

/** Commits after `COLOUR_MS` of quiet per field, or at once with `now`; the pending ones on unmount. */
function useQuiet(): (field: string, fn: (() => void) | null, now?: boolean) => void {
  const pend = useRef(new Map<string, { timer: number; fn: () => void }>());
  useEffect(() => () => {
    for (const p of pend.current.values()) {
      window.clearTimeout(p.timer);
      p.fn();
    }
    pend.current.clear();
  }, []);
  return useCallback((field, fn, now = false) => {
    const m = pend.current;
    const old = m.get(field);
    if (old) window.clearTimeout(old.timer);
    const run = fn ?? old?.fn;
    m.delete(field);
    if (!run) return;
    if (now) run();
    else m.set(field, { fn: run, timer: window.setTimeout(() => (m.delete(field), run()), COLOUR_MS) });
  }, []);
}

function Field({ id, label, unit, children }: { id: string; label: string; unit?: string; children: ReactNode }) {
  return (
    <div className={s.field} data-look={id}>
      <label className={s.label} htmlFor={`inl-look-${id}`}>
        <span>{label}</span>
        {unit && <span className={s.mono}>{unit}</span>}
      </label>
      <div className={s.inputRow}>{children}</div>
    </div>
  );
}

export default function TraceInspector({ x, target }: { x: InlSession; target: TraceTarget }) {
  const { t } = useI18n();
  const { key, kind, id } = target;
  useShownTraces(key);
  const kindLook = useKindLook(kind === ALL_KINDS ? '' : kind);
  const tr = shownTrace(key, id);
  const logs = x.logs?.logs ?? [];
  const li = id.startsWith('log:') ? logs.findIndex((l) => l.id === id.slice(4)) : -1;
  const log = li >= 0 ? logs[li] : null;
  const fromChart = kind !== ALL_KINDS;
  const [scope, setScope] = useState<'all' | 'chart'>(() => (fromChart && (!log || hasLook(getLooks()[kind]?.traces[id])) ? 'chart' : 'all'));
  const K = log && scope === 'all' ? ALL_KINDS : kind;
  const looks = getLooks();
  const own = looks[K]?.traces[id];
  const st: TraceStyle = K === ALL_KINDS ? own ?? {} : kindTraces(looks, kind)[id] ?? {};
  const drawn = tr?.drawn ?? {};
  const tk = tr?.kind ?? 'line';
  const name = log ? logName(x.edit, log) : target.name;
  const chart = fromChart ? chartName(t, kind) : '';
  const quiet = useQuiet();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const head = useRef<HTMLHeadingElement | null>(null);
  const root = useRef<HTMLElement | null>(null);

  // The section in view and focused on each opening (its colour field from the Logs swatch).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      // Only the panel's own scroller moves (never the page), the heading kept below its sticky head.
      const h = head.current;
      let sc = h?.parentElement ?? null;
      while (sc && !(sc.scrollHeight > sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (h && sc && sc !== document.documentElement && sc !== document.body) {
        const top = h.getBoundingClientRect().top - sc.getBoundingClientRect().top;
        if (top < 48 || top > sc.clientHeight - 120) sc.scrollTop += top - 48;
      }
      // W2: never taken from a field being typed in elsewhere (a log's rename begun by the double-click that opened it).
      const a = document.activeElement;
      if (a instanceof HTMLElement && a.matches('input:not([type=checkbox]):not([type=radio]), textarea') && !root.current?.contains(a)) return;
      const c = target.colour ? root.current?.querySelector<HTMLButtonElement>('[data-testid=inl-look-colour]') : null;
      (c ?? head.current)?.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(raf);
  }, [target.seq, target.colour]);
  // A log's trace whose log is gone (closed, joined) has nothing to show.
  useEffect(() => {
    if (kind === ALL_KINDS && !log) closeTrace();
  }, [kind, log]);

  const send = (change: PlotChange, next: (p: PlotsState) => PlotsState) => {
    const p = x.edit.plots ?? EMPTY_PLOTS;
    if (next(p) !== p) sendLook(change, next);
  };
  const num = (field: 'width' | 'markerSize' | 'opacity', v: string, now = false) => {
    setDraft((d) => ({ ...d, [field]: v }));
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n)) return;
    const val = field === 'opacity' ? n / 100 : n;
    const k = K;
    quiet(field, () => {
      setDraft((d) => {
        const { [field]: _, ...rest } = d;
        return rest;
      });
      const cur = getLooks()[k]?.traces[id]?.[field];
      if (field === 'opacity' ? Math.abs((cur ?? 1) - val) < 1e-9 : cur === val) return;
      if (field === 'width') send({ kind: 'width', name }, (p) => setWidth(p, k, id, val));
      else if (field === 'markerSize') send({ kind: 'marker', name }, (p) => setMarkerSize(p, k, id, val));
      else send({ kind: 'opacity', name }, (p) => setOpacity(p, k, id, val));
    }, now);
  };
  const leave = (field: string) => quiet(field, null, true);

  // The colour: a log's in every chart is `edit.colours` (after the quiet), else the kind's (plotLooks' preview).
  const colour = draft.colour ?? (K === ALL_KINDS && log ? logColour(x.edit, log, li) : kindLook.style.traces[id]?.colour ?? tr?.colour ?? '#888888');
  const onColour = (hex: string) => {
    if (!(K === ALL_KINDS && log)) {
      colourTrace(kind, id, hex, name);
      return;
    }
    if (!HEX.test(hex)) return;
    setDraft((d) => ({ ...d, colour: hex }));
    const lg = log;
    quiet('colour', () => {
      setDraft(({ colour: _, ...rest }) => rest);
      x.commitWith(t('inl.undo.traceColour', { name }), (e) => (logColour(e, lg, li).toLowerCase() === hex.toLowerCase() ? e : { ...e, colours: { ...e.colours, [lg.id]: hex } }));
    });
  };
  const reset = () => {
    quiet('colour', null);
    if (K === ALL_KINDS && log) {
      const lg = log;
      x.commitWith(t('inl.undo.traceReset', { name }), (e) => {
        const { [lg.id]: _, ...colours } = e.colours;
        return { ...e, colours, plots: resetTrace(e.plots ?? EMPTY_PLOTS, ALL_KINDS, id) };
      });
    } else send({ kind: 'resetTrace', name }, (p) => resetTrace(p, kind, id));
  };
  const resettable = hasLook(own) || (K === ALL_KINDS && !!log && x.edit.colours[log.id] !== undefined);

  const lines = tk === 'line' || tk === 'guide';
  const markers = tk === 'line' || tk === 'points';
  const marker = st.marker ?? drawn.marker ?? (tk === 'points' ? 'circle' : 'none');
  const shapes = tk === 'points' ? MARKER_SHAPES.filter((m) => m !== 'none') : MARKER_SHAPES;
  const numVal = (field: 'width' | 'markerSize' | 'opacity', v: number) => draft[field] ?? String(Math.round(v * 100) / 100);
  const dataScope = log ? scope : 'kind';
  const title = log || !fromChart ? t('inl.look.title', { name }) : t('inl.look.titleChart', { name, chart });

  return (
    <section ref={root} className={`${ps.inspSection} ${s.trace}`} data-testid="inl-trace-inspector" data-trace={id} data-kind={K} data-scope={dataScope} aria-labelledby="inl-look-title">
      <div className={s.traceHead}>
        <h3 id="inl-look-title" ref={head} tabIndex={-1} className={s.traceTitle} data-testid="inl-look-title">{title}</h3>
        <button type="button" className={s.traceClose} onClick={closeTrace} aria-label={t('inl.look.close')} title={t('inl.look.close')} data-testid="inl-look-close">
          ×
        </button>
      </div>
      <div className={`${ps.inspBody} ${s.stack}`}>
        {log && fromChart && (
          <fieldset className={s.scope} data-testid="inl-look-scope">
            <legend className={s.label}>{t('inl.look.scope')}</legend>
            {(['all', 'chart'] as const).map((v) => (
              <label key={v} className={s.check}>
                <input type="radio" name="inl-look-scope" value={v} checked={scope === v} onChange={() => setScope(v)} data-testid={`inl-look-scope-${v}`} />
                <span>{v === 'all' ? t('inl.look.scopeAll') : t('inl.look.scopeChart', { chart })}</span>
              </label>
            ))}
          </fieldset>
        )}
        {log && scope === 'all' && <p className={s.note}>{t('inl.look.allNote')}</p>}
        {!log && fromChart && <p className={s.note}>{t('inl.look.kindNote', { chart })}</p>}
        {!tr && fromChart && <p className={s.note}>{t('inl.look.gone')}</p>}
        <div className={s.field} data-look="colour">
          <span className={s.label}>{t('inl.look.colour')}</span>
          <ColorSwatchPicker value={colour} ariaLabel={t('inl.looks.colourOf', { name })} testId="inl-look-colour" onChange={onColour} />
        </div>
        {lines && (
          <>
            <Field id="width" label={t('inl.look.width')} unit="px">
              <input id="inl-look-width" className={s.input} type="number" min={LOOK_RANGE.width[0]} max={LOOK_RANGE.width[1]} step={0.25} value={numVal('width', st.width ?? drawn.width ?? 1)} onChange={(e) => num('width', e.target.value)} onBlur={() => leave('width')} data-testid="inl-look-width" />
            </Field>
            <Field id="dash" label={t('inl.look.dash')}>
              <select id="inl-look-dash" className={s.input} value={st.dash ?? drawn.dash ?? 'solid'} onChange={(e) => send({ kind: 'dash', name }, (p) => setDash(p, K, id, e.target.value as LineStyle))} data-testid="inl-look-dash">
                {LINE_STYLES.map((d) => <option key={d} value={d}>{t(`inl.look.dash.${d}`)}</option>)}
              </select>
            </Field>
          </>
        )}
        {markers && (
          <>
            <Field id="marker" label={t('inl.look.marker')}>
              <select id="inl-look-marker" className={s.input} value={marker} onChange={(e) => send({ kind: 'marker', name }, (p) => setMarker(p, K, id, e.target.value as MarkerShape))} data-testid="inl-look-marker">
                {shapes.map((m) => <option key={m} value={m}>{t(`inl.look.marker.${m}`)}</option>)}
              </select>
            </Field>
            <Field id="markerSize" label={t('inl.look.markerSize')} unit="px">
              <input id="inl-look-markerSize" className={s.input} type="number" min={LOOK_RANGE.markerSize[0]} max={LOOK_RANGE.markerSize[1]} step={0.5} disabled={marker === 'none'} value={numVal('markerSize', st.markerSize ?? drawn.markerSize ?? LOOK_MARKER_SIZE)} onChange={(e) => num('markerSize', e.target.value)} onBlur={() => leave('markerSize')} data-testid="inl-look-markerSize" />
            </Field>
          </>
        )}
        <Field id="opacity" label={t('inl.look.opacity')} unit="%">
          <input id="inl-look-opacity" className={s.input} type="number" min={10} max={100} step={5} value={numVal('opacity', (st.opacity ?? 1) * 100)} onChange={(e) => num('opacity', e.target.value)} onBlur={() => leave('opacity')} data-testid="inl-look-opacity" />
        </Field>
        <Field id="label" label={t('inl.look.name')}>
          <input
            id="inl-look-label"
            className={`${s.input} ${s.text}`}
            type="text"
            maxLength={LOOK_RANGE.label}
            placeholder={t('inl.look.nameHint')}
            value={draft.label ?? st.label ?? ''}
            onChange={(e) => setDraft((d) => ({ ...d, label: e.target.value }))}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
            }}
            onBlur={() => {
              const v = draft.label;
              setDraft(({ label: _, ...rest }) => rest);
              if (v === undefined || v.trim() === (st.label ?? '')) return;
              send({ kind: 'label', name }, (p) => setLabel(p, K, id, v || null));
            }}
            data-testid="inl-look-label"
          />
        </Field>
        {fromChart && (
          <label className={s.check}>
            <input type="checkbox" checked={!traceHidden(kind, id)} onChange={(e) => hideTrace(kind, id, !e.target.checked, name)} data-testid="inl-look-shown" />
            <span>{t('inl.look.shown')}</span>
          </label>
        )}
        <div>
          <button type="button" className={s.back} onClick={reset} disabled={!resettable} data-testid="inl-look-reset">
            {t('inl.look.reset')}
          </button>
        </div>
      </div>
    </section>
  );
}
