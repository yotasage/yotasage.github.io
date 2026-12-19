/**
 * W5b (D60, R26): the left panel's Traces tab rows, the part `traces` (tracesPart.ts), drawn as the plotter's Data &
 * Layers trace rows (components/Plotter/TracesPanel.tsx: its Plotter.module.css classes `traceList`, `traceRow`,
 * `traceRowSelected`, `iconBtn`, `traceLabel`, `runMeta`, `dropHint` and its icons). Per trace of the chart shown
 * (`inl-traces-list`, `data-kind`, `data-count`; rows `inl-trace-row` with `data-trace`, `data-hidden`, `data-colour`,
 * `data-look` and `data-current` while it is opened in the Inspector):
 * - the eye (`inl-trace-<id>`, `aria-pressed` while shown): a click hides or shows it, an Alt-click shows only it, or
 *   every trace again when it is the only one shown (plotLooks.ts' `soloTrace`), each one undo entry;
 * - its mark, a short line in its colour, width, dash, opacity and marker (faded while hidden);
 * - its name;
 * - the inspect button (`inl-trace-props-<id>`, the keyboard's way), as a press on the row's box (LogCards.tsx' rule:
 *   not on a control inside it, not the second press of a double-click), opens it in the Inspector's section Trace.
 * A trace is computed, so it is hidden, never removed: no Delete. Under the rows, the kind's looks back to their
 * defaults (`inl-traces-reset`) and the legend back in its corner (`inl-traces-legend-auto`); its colour and the rest of
 * its looks are the Inspector's.
 */
import type { MouseEvent } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import '../../lib/ui/i18nRegister/inlLooks2';
import type { ChartTrace, TraceStyle } from '../../lib/inl/plot/frame';
import { IconEdit, IconEye, IconEyeOff } from '../Plotter/PlotterIcons';
import { chartName } from './chartName';
import { getLooks, hideTrace, moveLegend, openTrace, useKindLook, useTraceTarget } from './plotLooks';
import { resetKind, soloTrace } from './plotLooksMore';
import pl from '../../styles/Plotter.module.css';
import rs from '../../styles/InlResults.module.css';

const DASH: Record<string, string | undefined> = { dashed: '4 2', dotted: '1 2', dashdot: '4 2 1 2' };
const SHAPE: Record<string, string> = { circle: 'M14 6a3 3 0 1 1-6 0a3 3 0 1 1 6 0z', square: 'M8 3h6v6h-6z', triangle: 'M11 2.5l3.5 6.5h-7z', diamond: 'M11 2l4 4-4 4-4-4z' };

/** A short line in the trace's colour, width, dash, opacity and marker (faded while hidden, as the plotter's swatch). */
function Sample({ tr, st, hidden }: { tr: ChartTrace; st: TraceStyle | undefined; hidden: boolean }) {
  const c = st?.colour || tr.colour;
  const w = Math.min(4, st?.width ?? tr.drawn?.width ?? 1.5);
  const dash = st?.dash ?? tr.drawn?.dash;
  const mk = st?.marker ?? tr.drawn?.marker ?? (tr.kind === 'points' ? 'circle' : 'none');
  const line = tr.kind === 'line' || tr.kind === 'guide';
  return (
    <svg width="22" height="12" viewBox="0 0 22 12" aria-hidden="true" className={rs.traceSample} style={{ opacity: (st?.opacity ?? 1) * (hidden ? 0.35 : 1) }}>
      {line ? <line x1="1" y1="6" x2="21" y2="6" stroke={c} strokeWidth={w} strokeDasharray={dash ? DASH[dash] : undefined} /> : !(mk !== 'none' && tr.kind === 'points') && <rect x="3" y="2" width="16" height="8" fill={c} />}
      {mk !== 'none' && (tr.kind === 'line' || tr.kind === 'points') && (mk === 'cross' ? <path d="M8 3l6 6M14 3l-6 6" stroke={c} strokeWidth="1.5" /> : <path d={SHAPE[mk] ?? SHAPE.circle} fill={c} />)}
    </svg>
  );
}

/** A press on a row's box, not on a control inside it (LogCards.tsx' rule) nor a double-click's second press. */
const SKIP = 'input, select, textarea, a, label, [role=menu], [data-row-skip], button';
const pressed = (ev: MouseEvent): boolean => !(ev.target as Element).closest(SKIP) && ev.detail < 2;

export function TracesRows({ chartKey, kind, traces }: { chartKey: string; kind: string; traces: readonly ChartTrace[] }) {
  const { t } = useI18n();
  const { style, place } = useKindLook(kind);
  const tg = useTraceTarget();
  const look = getLooks()[kind];
  const ids = traces.map((tr) => tr.id);
  return (
    <div className={rs.tracesTab} data-testid="inl-traces-list" data-kind={kind} data-count={traces.length}>
      <div className={pl.runMeta}>{t('inl.looks.soloHint')}</div>
      {!traces.length ? (
        <p className={pl.dropHint}>{t('inl.looks.none')}</p>
      ) : (
        <div className={pl.traceList} role="list" aria-label={t('inl.looks.listOf', { chart: chartName(t, kind) })}>
          {traces.map((tr) => {
            const s = style.traces[tr.id];
            const hidden = !!s?.hidden;
            const name = tr.label;
            const current = !!tg && tg.id === tr.id && (tg.kind === kind || tg.kind === '*');
            const open = () => openTrace(chartKey, kind, tr.id, name);
            return (
              <div
                key={tr.id}
                role="listitem"
                className={`${pl.traceRow} ${pl.traceRowCompact} ${current ? pl.traceRowSelected : ''}`}
                onClick={(ev) => {
                  if (pressed(ev)) open();
                }}
                data-testid="inl-trace-row"
                data-trace={tr.id}
                data-hidden={hidden ? '' : undefined}
                data-current={current ? 'true' : undefined}
                data-colour={s?.colour || tr.colour}
                data-look={JSON.stringify({ width: s?.width, dash: s?.dash, marker: s?.marker, markerSize: s?.markerSize, opacity: s?.opacity, label: s?.label })}
              >
                <button
                  type="button"
                  className={pl.iconBtn}
                  aria-pressed={!hidden}
                  aria-label={t('inl.looks.eyeOf', { name })}
                  title={t('inl.looks.eyeTip')}
                  data-testid={`inl-trace-${tr.id}`}
                  onClick={(e) => {
                    if (e.altKey) soloTrace(kind, tr.id, ids, name);
                    else hideTrace(kind, tr.id, !hidden, name);
                  }}
                >
                  {hidden ? <IconEyeOff size={13} /> : <IconEye size={13} />}
                </button>
                <Sample tr={tr} st={s} hidden={hidden} />
                <span className={pl.traceLabel} title={name} data-testid={`inl-trace-name-${tr.id}`}>
                  {name}
                </span>
                <button type="button" className={pl.iconBtn} onClick={open} aria-label={t('inl.looks.propsOf', { name })} title={t('inl.looks.props')} data-testid={`inl-trace-props-${tr.id}`}>
                  <IconEdit size={12} />
                </button>
              </div>
            );
          })}
        </div>
      )}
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
