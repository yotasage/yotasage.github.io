/**
 * V4b-2 (D36): **Traces ▾** in the stage's strip (`inl-chart-traces`, an icon with its name as the label, so the
 * one-row strip keeps its room at 1280 px), the keyboard's way to the legend: a check box
 * (`inl-trace-<id>`) and a colour button (`inl-trace-colour-<id>`, `ColorSwatchPicker`) per trace of the chart shown
 * (as it last drew them, plotLooks.ts), its own colour again (`inl-trace-own-<id>`) where one was picked, the kind's
 * looks back to their defaults (`inl-traces-reset`) and the legend back in its corner (`inl-traces-legend-auto`). One
 * state with the legend and Show ▾: every change goes through plotLooks.ts and is one undo entry.
 */
import { useI18n } from '../../lib/ui/i18n';
import { kindOfKey } from '../../lib/inl/plot/view';
import ToolbarMenu from '../Plotter/ToolbarMenu';
import { IconLayers } from '../Plotter/PlotterIcons';
import ColorSwatchPicker from '../Plotter/ColorSwatchPicker';
import { colourTrace, getLooks, hideTrace, moveLegend, ownColour, resetKind, useKindLook, useShownTraces } from './plotLooks';
import { useViewStrip } from './plotViews';
import rs from '../../styles/InlResults.module.css';

export default function TracesMenu() {
  const { t } = useI18n();
  const { key } = useViewStrip();
  const shown = useShownTraces(key);
  const kind = shown?.kind ?? (key ? kindOfKey(key) : '');
  const { style, place } = useKindLook(kind);
  if (!key || !shown) return null;
  const look = getLooks()[kind];
  return (
    <span className={rs.stripItem} data-testid="inl-chart-traces-wrap" data-kind={kind} data-count={shown.traces.length}>
      <ToolbarMenu label={t('inl.looks.tracesTitle')} icon={<IconLayers size={14} />} testId="inl-chart-traces" kind="dialog" active={!!look} className={look ? rs.menuOn : undefined}>
        <div className={rs.tracesPop}>
          {!shown.traces.length && <p className={rs.tracesHelp}>{t('inl.looks.none')}</p>}
          {shown.traces.map((tr) => {
            const s = style.traces[tr.id];
            const hidden = !!s?.hidden;
            const colour = s?.colour || tr.colour;
            return (
              <div key={tr.id} className={rs.traceRow} data-hidden={hidden ? '' : undefined} data-trace={tr.id}>
                <label title={tr.label}>
                  <input type="checkbox" checked={!hidden} onChange={(e) => hideTrace(kind, tr.id, !e.target.checked, tr.label)} data-testid={`inl-trace-${tr.id}`} />
                  {tr.label}
                </label>
                <ColorSwatchPicker value={colour} ariaLabel={t('inl.looks.colourOf', { name: tr.label })} testId={`inl-trace-colour-${tr.id}`} onChange={(hex) => colourTrace(kind, tr.id, hex, tr.label)} />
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
      </ToolbarMenu>
    </span>
  );
}
