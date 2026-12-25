/**
 * The Measurements tab's cursor table (moved out of AnalysisPanel.tsx in N3): every visible analog trace's values at A
 * and B with ΔY and ΔY/ΔX. With linked lanes (two or more analog lanes, lib/plotter/linkedCursors.ts) the rows are
 * grouped by lane under a head row with the lane's ΔX and 1/ΔX, and a toggle shows or hides the lanes' value tags on
 * the plot and in exports (`cursors.laneValues`, a cursor setting like the others: view state, no undo entry; also in the command palette).
 */
import type { CursorState, FigureConfig } from '../../lib/plotter/types';
import { formatEng } from '../../lib/plotter/types';
import { cursorDeltaX, linkedLanesOf } from '../../lib/plotter/linkedCursors';
import { measuredLabel } from '../../lib/plotter/sweepView';
import type { PageTrace } from '../../lib/plotter/traceResolve';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';

export interface CursorTableRow {
  tr: PageTrace;
  ya: number;
  yb: number;
  dy: number;
  slope: number;
}

interface CursorTableProps {
  rows: CursorTableRow[];
  traces: PageTrace[];
  figure: FigureConfig;
  cursors: CursorState;
  activeTraceId: string | null;
  xUnit: string;
  onSelectActiveTrace: (id: string) => void;
  onUpdateCursors: (patch: Partial<CursorState>) => void;
}

const fmt = (v: number, u: string) => (Number.isFinite(v) ? formatEng(v, u) : '—');

export default function CursorTable({ rows, traces, figure, cursors, activeTraceId, xUnit, onSelectActiveTrace, onUpdateCursors }: CursorTableProps) {
  const { t } = useI18n();
  if (rows.length < 2) return null;
  const lanes = linkedLanesOf(traces, figure);
  const byId = new Map(rows.map((r) => [r.tr.config.id, r]));
  const freqUnit = xUnit === 's' ? 'Hz' : xUnit ? `1/${xUnit}` : '';
  const { dx, inv } = cursorDeltaX(cursors.a, cursors.b);
  const on = cursors.laneValues !== false;

  const row = (r: CursorTableRow, lane: number | null) => {
    const u = r.tr.config.unit ?? '';
    const su = u && xUnit ? `${u}/${xUnit}` : '';
    return (
      <tr
        key={r.tr.config.id}
        className={r.tr.config.id === activeTraceId ? styles.dataTableRowActive : undefined}
        onClick={() => onSelectActiveTrace(r.tr.config.id)}
        style={{ cursor: 'pointer' }}
        data-testid="plotter-cursor-row"
        data-trace-id={r.tr.config.id}
        data-lane={lane ?? undefined}
        data-ya={r.ya}
        data-yb={r.yb}
        data-dy={r.dy}
      >
        <td>
          <span className={styles.tableTraceCell}>
            <span className={styles.traceSwatch} style={{ background: r.tr.config.color }} />
            {measuredLabel(r.tr)}
          </span>
        </td>
        <td>{fmt(r.ya, u)}</td>
        <td>{fmt(r.yb, u)}</td>
        <td>{fmt(r.dy, u)}</td>
        <td>{fmt(r.slope, su)}</td>
      </tr>
    );
  };

  const head = (
    <thead>
      <tr>
        <th>{t('plotter.table.trace')}</th>
        <th>Y(A)</th>
        <th>Y(B)</th>
        <th>ΔY</th>
        <th>ΔY/ΔX</th>
      </tr>
    </thead>
  );

  if (lanes.length === 0) {
    return (
      <div className={styles.previewTableWrap} style={{ marginTop: '0.7rem' }} data-testid="plotter-cursor-table">
        <table className={styles.dataTable}>
          {head}
          <tbody>{rows.map((r) => row(r, null))}</tbody>
        </table>
      </div>
    );
  }

  return (
    <div style={{ marginTop: '0.7rem' }} data-testid="plotter-cursor-table" data-linked="true">
      <div className={styles.checkRow}>
        <label className={styles.fieldLabel} title={t('plotter.linked.toggleTip')}>
          <input type="checkbox" checked={on} data-testid="plotter-lane-values" onChange={() => onUpdateCursors({ laneValues: !on })} /> {t('plotter.linked.toggle')}
        </label>
      </div>
      <div className={styles.previewTableWrap}>
        <table className={styles.dataTable} aria-label={t('plotter.linked.title')}>
          {head}
          <tbody>
            {lanes.map(({ lane, traces: laneTraces }) => [
              <tr key={`lane-${lane}`} data-testid="plotter-lane-head" data-lane={lane} data-dx={dx} data-inv={inv}>
                <th colSpan={5} scope="rowgroup" style={{ textAlign: 'left' }}>
                  {t('plotter.linked.laneHead', { n: lane + 1, dx: fmt(dx, xUnit), inv: fmt(inv, freqUnit) })}
                </th>
              </tr>,
              ...laneTraces.map((tr) => byId.get(tr.config.id)).filter((r): r is CursorTableRow => r !== undefined).map((r) => row(r, lane)),
            ])}
          </tbody>
        </table>
      </div>
      <p className={styles.fieldLabel} style={{ marginTop: '0.35rem' }}>{t('plotter.linked.crowded')}</p>
    </div>
  );
}
