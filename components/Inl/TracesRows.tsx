/**
 * V4b-2 (D36), P5b (D52, B-JS): the rows of Traces ▾ (TracesMenu.tsx), in the part `look`: per trace of the chart shown
 * a check box (`inl-trace-<id>`), a colour button (`inl-trace-colour-<id>`), "Properties…" (`inl-trace-props-<id>`,
 * closing the menu and opening the trace in the Inspector's section Trace) and its own colour again
 * (`inl-trace-own-<id>`); the kind's looks back to their defaults (`inl-traces-reset`) and the legend back in its
 * corner (`inl-traces-legend-auto`). Each row carries its look (`data-look`: width, dash, marker, opacity as set) and a
 * small sample of the line as drawn with it.
 */
import { useI18n } from '../../lib/ui/i18n';
import type { ChartTrace, TraceStyle } from '../../lib/inl/plot/frame';
import ColorSwatchPicker from '../Plotter/ColorSwatchPicker';
import { useCloseMenu } from '../Plotter/ToolbarMenu';
import { colourTrace, getLooks, hideTrace, moveLegend, openTrace, ownColour, resetKind, useKindLook } from './plotLooks';
import rs from '../../styles/InlResults.module.css';

const DASH: Record<string, string | undefined> = { dashed: '4 2', dotted: '1 2', dashdot: '4 2 1 2' };
const SHAPE: Record<string, string> = { circle: 'M14 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0z', square: 'M8 3h6v6h-6z', triangle: 'M11 2.5l3.5 6.5h-7z', diamond: 'M11 2l4 4-4 4-4-4z' };

/** A short line in the trace's colour, width, dash, opacity and marker (Traces ▾ shows the look). */
function Sample({ tr, st }: { tr: ChartTrace; st: TraceStyle | undefined }) {
  const c = st?.colour || tr.colour;
  const w = Math.min(4, st?.width ?? tr.drawn?.width ?? 1.5);
  const dash = st?.dash ?? tr.drawn?.dash;
  const mk = st?.marker ?? tr.drawn?.marker ?? (tr.kind === 'points' ? 'circle' : 'none');
  const line = tr.kind === 'line' || tr.kind === 'guide';
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true" className={rs.traceSample} style={{ opacity: st?.opacity ?? 1 }}>
      {line ? <line x1="1" y1="6" x2="21" y2="6" stroke={c} strokeWidth={w} strokeDasharray={dash ? DASH[dash] : undefined} /> : !(mk !== 'none' && tr.kind === 'points') && <rect x="3" y="2" width="16" height="8" fill={c} />}
      {mk !== 'none' && (tr.kind === 'line' || tr.kind === 'points') && (mk === 'cross' ? <path d="M8 3l6 6M14 3l-6 6" stroke={c} strokeWidth="1.5" /> : <path d={SHAPE[mk] ?? SHAPE.circle} fill={c} />)}
    </svg>
  );
}

export function TracesRows({ chartKey, kind, traces }: { chartKey: string; kind: string; traces: readonly ChartTrace[] }) {
  const { t } = useI18n();
  const { style, place } = useKindLook(kind);
  const look = getLooks()[kind];
  return (
        <div className={rs.tracesPop}>
          {!traces.length && <p className={rs.tracesHelp}>{t('inl.looks.none')}</p>}
          {traces.map((tr) => {
            const s = style.traces[tr.id];
            const hidden = !!s?.hidden;
            const colour = s?.colour || tr.colour;
            return (
              <div key={tr.id} className={rs.traceRow} data-hidden={hidden ? '' : undefined} data-trace={tr.id} data-look={JSON.stringify({ width: s?.width, dash: s?.dash, marker: s?.marker, markerSize: s?.markerSize, opacity: s?.opacity, label: s?.label })}>
                <label title={tr.label}>
                  <input type="checkbox" checked={!hidden} onChange={(e) => hideTrace(kind, tr.id, !e.target.checked, tr.label)} data-testid={`inl-trace-${tr.id}`} />
                  <Sample tr={tr} st={s} />
                  {tr.label}
                </label>
                <ColorSwatchPicker value={colour} ariaLabel={t('inl.looks.colourOf', { name: tr.label })} testId={`inl-trace-colour-${tr.id}`} onChange={(hex) => colourTrace(kind, tr.id, hex, tr.label)} />
                <PropsBtn chartKey={chartKey} kind={kind} id={tr.id} name={tr.label} />
                {s?.colour ? (
                  <button type="button" className={rs.viewBtn} onClick={() => ownColour(kind, tr.id, tr.label)} aria-label={t('inl.looks.ownColour', { name: tr.label })} title={t('inl.looks.ownColour', { name: tr.label })} data-testid={`inl-trace-own-${tr.id}`}>
                    ↺
                  </button>
                ) : (
                  <span />
                )}
              </div>
            );
          })}
          <div className={rs.tracesFoot}>
            <button type="button" className={rs.looksBtn} onClick={() => resetKind(kind)} disabled={!look} data-testid="inl-traces-reset">
              {t('inl.looks.reset')}
            </button>
            <button type="button" className={rs.looksBtn} onClick={() => moveLegend(kind, null)} disabled={!place} data-testid="inl-traces-legend-auto">
              {t('inl.looks.legendAuto')}
            </button>
          </div>
          <p className={rs.tracesHelp}>{t('inl.looks.help')}</p>
        </div>
  );
}

/** P5b: a row's "Properties…" (inside the menu, so it can close it first). */
function PropsBtn({ chartKey, kind, id, name }: { chartKey: string; kind: string; id: string; name: string }) {
  const { t } = useI18n();
  const close = useCloseMenu();
  return (
    <button
      type="button"
      className={rs.viewBtn}
      onClick={() => {
        close();
        openTrace(chartKey, kind, id, name);
      }}
      aria-label={t('inl.looks.propsOf', { name })}
      title={t('inl.looks.props')}
      data-testid={`inl-trace-props-${id}`}
    >
      ⋯
    </button>
  );
}
