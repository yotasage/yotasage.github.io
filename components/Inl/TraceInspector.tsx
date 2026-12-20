/**
 * P5b (D52, D53): the Inspector's section **Trace** (`inl-trace-inspector`, `data-trace`, `data-scope`), the part `look`
 * loaded on first use (InlInspector.tsx' `TraceSection`). It shows the trace plotLooks.ts' `openTrace` named (the log's
 * swatch in Logs, the legend popover's "More…", a double-click on a legend name, a Traces tab row's press or inspect button) and only the
 * looks its kind draws: colour (the plotter's ColorSwatchPicker: swatches, the native picker, a typed hex), line width
 * and style (`line`, `guide`), markers and their size (`line`, `points`), opacity, the name in the legend, shown in this
 * chart (from a chart), reset. A log's trace (`log:<id>`) is the log's look in every chart (its colour in
 * `edit.colours`, the rest under the looks' kind `*`), or "Only in this chart" (the chart's kind) when opened from one;
 * a chart's own trace is per chart kind. Each change is one undo entry through P5a's setters (plotState.ts); numbers
 * and the colour are committed after `COLOUR_MS` of quiet or when the field is left, and a value that changes nothing
 * makes no entry.
 * W4b-2 (BL466): drawn as a plain section "Trace" of the Inspector (the plotter's `Section`, `inl-inspector-section-trace`
 * and `-toggle-trace`), with no head or × of its own: the Inspector's head names the trace and its × closes it.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlLooks2';
import { LINE_STYLES, LOOK_MARKER_SIZE, LOOK_RANGE, MARKER_SHAPES, type TraceStyle } from '../../lib/inl/plot/frame';
import { ALL_KINDS, EMPTY_PLOTS, type PlotChange, type PlotsState } from '../../lib/inl/plot/plotState';
import { drawOrderOf } from '../../lib/inl/plot/restyle';
import { moveTrace, resetTrace, setDash, setLabel, setMarker, setMarkerSize, setOpacity, setWidth, type TraceMove } from '../../lib/inl/plot/lookSetters';
import type { LineStyle, MarkerShape } from '../../lib/plotter/types';
import ColorSwatchPicker from '../UI/ColorSwatchPicker';
import { Field as PlField, Row, Section } from '../Plotter/inspector/Field';
import type { PlOption } from '../Plotter/PlSelect';
import { Line, Pick } from './SettingFields';
import { chartName } from './chartName';
import { closeTrace, colourTrace, COLOUR_MS, getLooks, hideTrace, kindTraces, sendLook, shownTrace, traceHidden, useKindLook, useShownTraces, type TraceTarget } from './plotLooks';
import { logColour, logName } from './logLook';
import type { InlSession } from './useInlSession';
import s from '../../styles/InlSettings.module.css';

export { LegendPopover } from './LegendPopover';

const HEX = /^#(?:[0-9a-f]{3}|[0-9a-f]{6}|[0-9a-f]{8})$/i;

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

/** One look in the plotter's row (SettingFields.tsx's Line): label left, control right, the unit after it. */
function LookField({ id, label, unit, children }: { id: string; label: string; unit?: string; children: ReactNode }) {
  return (
    <Line label={label} htmlFor={`inl-look-${id}`} unit={unit} data={{ 'data-look': id }}>
      {children}
    </Line>
  );
}

export default function TraceInspector({ x, target }: { x: InlSession; target: TraceTarget }) {
  const { t } = useI18n();
  const { key, kind, id } = target;
  const chartTraces = useShownTraces(key)?.traces ?? [];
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
  const root = useRef<HTMLDivElement | null>(null);
  // W4b-2 (BL466): a plain section of the Inspector, open on each opening (the component is keyed by it).
  const [open, setOpen] = useState(true);

  // The section in view and focused on each opening (its colour field from the Logs swatch).
  useEffect(() => {
    const raf = requestAnimationFrame(() => {
      // Only the panel's own scroller moves (never the page); the Inspector's head is outside it (W4b-2).
      const h = root.current?.querySelector<HTMLButtonElement>('[data-testid=inl-inspector-toggle-trace]') ?? null;
      let sc = h?.parentElement ?? null;
      while (sc && !(sc.scrollHeight > sc.clientHeight && /auto|scroll/.test(getComputedStyle(sc).overflowY))) sc = sc.parentElement;
      if (h && sc && sc !== document.documentElement && sc !== document.body) {
        const top = h.getBoundingClientRect().top - sc.getBoundingClientRect().top;
        if (top < 0 || top > sc.clientHeight - 120) sc.scrollTop += top;
      }
      // W2: never taken from a field being typed in elsewhere (a log's rename begun by the double-click that opened it).
      const a = document.activeElement;
      if (a instanceof HTMLElement && a.matches('input:not([type=checkbox]):not([type=radio]), textarea') && !root.current?.contains(a)) return;
      const c = target.colour ? root.current?.querySelector<HTMLButtonElement>('[data-testid=inl-look-colour]') : null;
      (c ?? h)?.focus({ preventScroll: true });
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
  // K13b (BL451): the trace's place in its chart's order (legend top to bottom, drawn first to last), one undo entry a move.
  const order = drawOrderOf(chartTraces);
  const orderAt = order.indexOf(id);
  const move = (how: TraceMove) => send({ kind: 'order', name }, (p) => moveTrace(p, kind, order, id, how));
  const resettable = hasLook(own) || (K === ALL_KINDS && !!log && x.edit.colours[log.id] !== undefined);

  const lines = tk === 'line' || tk === 'guide';
  const markers = tk === 'line' || tk === 'points';
  const marker = st.marker ?? drawn.marker ?? (tk === 'points' ? 'circle' : 'none');
  const shapes = tk === 'points' ? MARKER_SHAPES.filter((m) => m !== 'none') : MARKER_SHAPES;
  const numVal = (field: 'width' | 'markerSize' | 'opacity', v: number) => draft[field] ?? String(Math.round(v * 100) / 100);
  const dataScope = log ? scope : 'kind';

  return (
    <div ref={root} className={s.trace} data-testid="inl-trace-inspector" data-trace={id} data-kind={K} data-scope={dataScope}>
      <Section id="trace" title={t('inl.shell.kindTrace')} testId="inl-inspector" open={open} onToggle={() => setOpen((o) => !o)}>
      <div className={s.stack}>
        {log && fromChart && (
          <PlField label={t('inl.look.scope')} group testId="inl-look-scope">
            <div className={s.scope}>
              {(['all', 'chart'] as const).map((v) => (
                <label key={v} className={s.check}>
                  <input type="radio" name="inl-look-scope" value={v} checked={scope === v} onChange={() => setScope(v)} data-testid={`inl-look-scope-${v}`} />
                  <span>{v === 'all' ? t('inl.look.scopeAll') : t('inl.look.scopeChart', { chart })}</span>
                </label>
              ))}
            </div>
          </PlField>
        )}
        {log && scope === 'all' && <p className={s.note}>{t('inl.look.allNote')}</p>}
        {!log && fromChart && <p className={s.note}>{t('inl.look.kindNote', { chart })}</p>}
        {!tr && fromChart && <p className={s.note}>{t('inl.look.gone')}</p>}
        <PlField label={t('inl.look.colour')} group>
          <ColorSwatchPicker value={colour} ariaLabel={t('inl.looks.colourOf', { name })} testId="inl-look-colour" onChange={onColour} />
        </PlField>
        {lines && (
          <>
            <LookField id="width" label={t('inl.look.width')} unit="px">
              <input id="inl-look-width" className={s.input} type="number" min={LOOK_RANGE.width[0]} max={LOOK_RANGE.width[1]} step={0.25} value={numVal('width', st.width ?? drawn.width ?? 1)} onChange={(e) => num('width', e.target.value)} onBlur={() => leave('width')} data-testid="inl-look-width" />
            </LookField>
            <LookField id="dash" label={t('inl.look.dash')}>
              <Pick id="inl-look-dash" label={t('inl.look.dash')} value={st.dash ?? drawn.dash ?? 'solid'} options={LINE_STYLES.map((d): PlOption<LineStyle> => [d, t(`inl.look.dash.${d}`)])}
                onChange={(v) => send({ kind: 'dash', name }, (p) => setDash(p, K, id, v))} />
            </LookField>
          </>
        )}
        {markers && (
          <>
            <LookField id="marker" label={t('inl.look.marker')}>
              <Pick id="inl-look-marker" label={t('inl.look.marker')} value={marker} options={shapes.map((m): PlOption<MarkerShape> => [m, t(`inl.look.marker.${m}`)])}
                onChange={(v) => send({ kind: 'marker', name }, (p) => setMarker(p, K, id, v))} />
            </LookField>
            <LookField id="markerSize" label={t('inl.look.markerSize')} unit="px">
              <input id="inl-look-markerSize" className={s.input} type="number" min={LOOK_RANGE.markerSize[0]} max={LOOK_RANGE.markerSize[1]} step={0.5} disabled={marker === 'none'} value={numVal('markerSize', st.markerSize ?? drawn.markerSize ?? LOOK_MARKER_SIZE)} onChange={(e) => num('markerSize', e.target.value)} onBlur={() => leave('markerSize')} data-testid="inl-look-markerSize" />
            </LookField>
          </>
        )}
        <LookField id="opacity" label={t('inl.look.opacity')} unit="%">
          <input id="inl-look-opacity" className={s.input} type="number" min={10} max={100} step={5} value={numVal('opacity', (st.opacity ?? 1) * 100)} onChange={(e) => num('opacity', e.target.value)} onBlur={() => leave('opacity')} data-testid="inl-look-opacity" />
        </LookField>
        <LookField id="label" label={t('inl.look.name')}>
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
        </LookField>
        {fromChart && (
          <LookField id="shown" label={t('inl.look.shown')}>
            <input type="checkbox" id="inl-look-shown" className={s.box} checked={!traceHidden(kind, id)} onChange={(e) => hideTrace(kind, id, !e.target.checked, name)} data-testid="inl-look-shown" />
          </LookField>
        )}
        {fromChart && order.length > 1 && orderAt >= 0 && (
          <LookField id="order" label={t('inl.look.order', { n: orderAt + 1, m: order.length })}>
            <span className={s.order} role="group" id="inl-look-order" aria-label={t('inl.look.order', { n: orderAt + 1, m: order.length })} data-testid="inl-look-order" data-at={orderAt}>
              {(['up', 'down', 'front'] as const).map((how) => (
                <button key={how} type="button" className={s.back} title={t(`inl.look.order.${how}Title`)} disabled={how === 'up' ? orderAt === 0 : orderAt === order.length - 1} onClick={() => move(how)} data-testid={`inl-look-order-${how}`}>
                  {t(`inl.look.order.${how}`)}
                </button>
              ))}
            </span>
          </LookField>
        )}
        <Row>
          <button type="button" className={s.back} onClick={reset} disabled={!resettable} data-testid="inl-look-reset">
            {t('inl.look.reset')}
          </button>
        </Row>
      </div>
      </Section>
    </div>
  );
}
