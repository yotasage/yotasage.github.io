/**
 * Inspector › Figure › Mode and Advanced (U2b). Mode shows only the settings of the mode on the plot
 * (`modeSettingGroups`): eye (trace, UI, offset, span, render style, palette, mask), histogram (trace, bins, density,
 * Gaussian), X-Y (X source), and in the time modes the mini-FFT, the waterfall offset and the protocol decoders.
 * Advanced: new spans and reference lines with their lists (the view bookmarks are the toolbar's popover, U3a).
 */

import { useState } from 'react';
import { IconPlus as Plus, IconTrash as Trash2 } from '../PlotterIcons';
import { IconX as X } from '../PlotterIcons';
import PlSelect from '../PlSelect';
import SiNumberInput from '../SiNumberInput';
import { useI18n } from '../../../lib/ui/i18n';
import { modeSettingGroups } from '../../../lib/plotter/inspectorState';
import { pickModeTrace } from '../../../lib/plotter/layoutMap';
import { MAX_MODE_TRACES, modeTracesPatch, pickModeTraces } from '../../../lib/plotter/modeTraces';
import { editLabel } from '../../../lib/plotter/session';
import {
  formatEng,
  parseEngNumber,
  type EyePaletteId,
  type EyeRenderStyle,
  type ProtocolDecoderConfig,
  type ProtocolKind,
  type ShadedSpanItem,
} from '../../../lib/plotter/types';
import styles from '../../../styles/Plotter.module.css';
import ins from '../../../styles/PlotterInspector.module.css';
import EyeUiControls from '../EyeUiControls';
import { SpecControls } from '../lazy';
import { Field, Hint, Row } from './Field';
import '../../../lib/ui/i18nRegister/plotterEye';
import '../../../lib/ui/i18nRegister/plotterMulti';
import type { InspectorProps } from './types';

const PALETTES: readonly (readonly [EyePaletteId, string])[] = [['phosphor', 'Phosphor'], ['viridis', 'Viridis'], ['thermal', 'Thermal'], ['ice', 'Ice']];
const PROTOCOLS: readonly (readonly [ProtocolKind, string])[] = [['uart', 'UART'], ['spi', 'SPI'], ['i2c', 'I2C'], ['can', 'CAN']];

export function FigureMode({ p }: { p: InspectorProps }) {
  const { t } = useI18n();
  const { figure, traces, xUnit, onUpdateFigure: up } = p;
  const groups = modeSettingGroups(figure.mode);
  const traceOpts = traces.map((tr) => [tr.config.id, tr.config.label] as const);
  const analog = traces.filter((tr) => tr.kind === 'analog');
  const eye = figure.eye;
  const eyeStyle: EyeRenderStyle = eye.renderStyle ?? 'persistence';
  const mask = eye.mask ?? { enabled: false, marginX: 0.25, marginY: 0.25 };
  const miniFft = figure.miniFft ?? { enabled: false, window: 'full' as const };
  const decoders = figure.decoders ?? [];
  const setDecoder = (id: string, patch: Partial<ProtocolDecoderConfig>) =>
    up({ decoders: decoders.map((d) => (d.id === id ? { ...d, ...patch } : d)) });

  // The traces Histogram or Eye mode uses (F15): the first in the list, N5: others ticked below it (one undo step each).
  const modeTrace = () => {
    const visible = traces.filter((tr) => tr.config.visible);
    // No trace chosen yet: the mode draws the first visible one (layout.ts), so the list shows it.
    const used = pickModeTrace(traces, figure) ?? visible[0] ?? null;
    const isEye = figure.mode === 'eye';
    const label = t(isEye ? 'plotter.mode.eyeTrace' : 'plotter.mode.histTrace');
    const shown = pickModeTraces(traces, figure).map((tr) => tr.config.id);
    const firstId = used?.config.id ?? null;
    const set = (ids: string[], key: 'plotter.multi.edit.traces' | 'plotter.multi.edit.one' = 'plotter.multi.edit.traces') => up(modeTracesPatch(figure, ids, firstId), editLabel(key));
    return (
      <>
        <Field label={label}>
          <PlSelect
            testId="plotter-mode-trace"
            ariaLabel={label}
            value={firstId ?? ''}
            disabled={visible.length === 0}
            placeholder={t('plotter.mode.noTrace')}
            onChange={(v) =>
              // One trace: only the trace changes (its settings stay, as before N5); several: v leads, the rest stay.
              shown.length <= 1
                ? up(isEye ? { eye: { ...eye, traceId: v } } : { histogram: { ...figure.histogram, traceId: v } })
                : set([v, ...shown.filter((id) => id !== v)])
            }
            options={visible.map((tr) => [tr.config.id, tr.config.label] as const)}
          />
        </Field>
        {visible.length > 1 && (
          <Field label={t('plotter.multi.also')}>
            <div className={ins.multiList} role="group" aria-label={t('plotter.multi.also')} data-testid="plotter-mode-traces" data-shown={shown.join(',')} title={t('plotter.multi.alsoHint', { n: MAX_MODE_TRACES })}>
              {visible.filter((tr) => tr.config.id !== firstId).map((tr) => {
                const on = shown.includes(tr.config.id);
                return (
                  <label key={tr.config.id} className={ins.multiItem}>
                    <input
                      type="checkbox"
                      data-testid={`plotter-mode-trace-${tr.config.id}`}
                      checked={on}
                      disabled={!on && shown.length >= MAX_MODE_TRACES}
                      onChange={(e) => set(e.target.checked ? [...shown, tr.config.id] : shown.filter((id) => id !== tr.config.id))}
                    />
                    <span className={ins.multiSwatch} style={{ background: tr.config.color }} aria-hidden="true" />
                    {tr.config.label}
                  </label>
                );
              })}
              {shown.length > 1 && used && (
                <button type="button" className={styles.toolBtn} data-testid="plotter-mode-one-trace" title={t('plotter.multi.oneTip', { trace: used.config.label })} onClick={() => set([used.config.id], 'plotter.multi.edit.one')}>
                  {t('plotter.multi.one')}
                </button>
              )}
            </div>
          </Field>
        )}
      </>
    );
  };

  return (
    <div className={ins.figurePart} data-testid="plotter-figure-mode" data-groups={groups.join(' ')}>
      {groups.includes('eye') && (
        <>
          {modeTrace()}
          <EyeUiControls plotHost={p.plotHost} traces={traces} figure={figure} xUnit={xUnit} onUpdateFigure={up} idPrefix="plotter-eye" />
          <Field label={t('plotter.studio.eyeStyle')}>
            <PlSelect
              testId="plotter-eye-render-style"
              ariaLabel={t('plotter.studio.eyeStyle')}
              value={eyeStyle}
              onChange={(v) => up({ eye: { ...eye, renderStyle: v } })}
              options={[['persistence', t('plotter.studio.eyePersistence')], ['uniform', t('plotter.studio.eyeUniform')]] as const}
            />
          </Field>
          {eyeStyle === 'persistence' && (
            <Field label={t('plotter.studio.eyePalette')}>
              <PlSelect testId="plotter-eye-palette" ariaLabel={t('plotter.studio.eyePalette')} value={eye.palette ?? 'phosphor'} onChange={(v) => up({ eye: { ...eye, palette: v } })} options={PALETTES} />
            </Field>
          )}
          <Field label={t('plotter.studio.eyeMask')}>
            {/* O2c: a mask turned on goes in the measured opening unless a position was chosen. */}
            <input type="checkbox" data-testid="plotter-eye-mask-toggle" checked={mask.enabled} onChange={(e) => up({ eye: { ...eye, mask: { ...mask, enabled: e.target.checked, place: mask.place ?? 'opening' } } })} />
          </Field>
          {mask.enabled && (
            <>
              <Field label={t('plotter.eye.maskPlace')}>
                <PlSelect
                  testId="plotter-eye-mask-place"
                  ariaLabel={t('plotter.eye.maskPlace')}
                  value={mask.place ?? 'centre'}
                  onChange={(v) => up({ eye: { ...eye, mask: { ...mask, place: v } } })}
                  options={[['opening', t('plotter.eye.maskOpening')], ['centre', t('plotter.eye.maskCentre')]] as const}
                />
              </Field>
              <Field label={t('plotter.studio.eyeMaskWidth')}>
                <SiNumberInput value={mask.marginX} min={0.05} max={0.48} step={0.02} onCommit={(v) => v !== null && up({ eye: { ...eye, mask: { ...mask, marginX: v } } })} />
              </Field>
              <Field label={t('plotter.studio.eyeMaskHeight')}>
                <SiNumberInput value={mask.marginY} min={0.05} max={0.48} step={0.02} onCommit={(v) => v !== null && up({ eye: { ...eye, mask: { ...mask, marginY: v } } })} />
              </Field>
            </>
          )}
        </>
      )}

      {groups.includes('spectrogram') && <SpecControls plotHost={p.plotHost} traces={traces} figure={figure} onUpdateFigure={up} idPrefix="plotter-spec" />}

      {groups.includes('histogram') && (
        <>
          {modeTrace()}
          <Field label={t('plotter.style.histBins')}>
            <SiNumberInput value={figure.histogram.bins} min={5} max={150} step={1} testId="plotter-hist-bins" onCommit={(v) => up({ histogram: { ...figure.histogram, bins: Math.max(5, Math.min(150, Math.round(v ?? 24))) } })} />
          </Field>
          <Field label={t('plotter.style.histDensity')}>
            <input type="checkbox" data-testid="plotter-hist-density" checked={figure.histogram.density} onChange={(e) => up({ histogram: { ...figure.histogram, density: e.target.checked } })} />
          </Field>
          <Field label={t('plotter.style.histGaussian')}>
            <input type="checkbox" data-testid="plotter-hist-gaussian" checked={figure.histogram.showGaussianFit} onChange={(e) => up({ histogram: { ...figure.histogram, showGaussianFit: e.target.checked } })} />
          </Field>
        </>
      )}

      {groups.includes('xy') && (analog.length > 0 ? (
        <Field label={t('plotter.style.xySource')}>
          <PlSelect testId="plotter-xy-source" ariaLabel={t('plotter.style.xySource')} value={figure.xyXTraceId ?? analog[0].config.id} onChange={(v) => up({ xyXTraceId: v })} options={analog.map((tr) => [tr.config.id, tr.config.label] as const)} />
        </Field>
      ) : <Hint>{t('plotter.mode.noTrace')}</Hint>)}

      {groups.includes('miniFft') && (
        <>
          <Field label={t('plotter.studio.miniFft')}>
            <input type="checkbox" data-testid="plotter-mini-fft-toggle" checked={miniFft.enabled} onChange={(e) => up({ miniFft: { ...miniFft, enabled: e.target.checked } })} />
          </Field>
          {miniFft.enabled && (
            <>
              <Field label={t('plotter.inspector.fig.window')}>
                <PlSelect testId="plotter-mini-fft-window" ariaLabel={t('plotter.inspector.fig.window')} value={miniFft.window} onChange={(v) => up({ miniFft: { ...miniFft, window: v } })} options={[['full', t('plotter.studio.miniFftFull')], ['cursors', t('plotter.studio.miniFftCursors')]] as const} />
              </Field>
              <Field label={t('plotter.inspector.fig.trace')}>
                <PlSelect
                  testId="plotter-mini-fft-trace"
                  ariaLabel={t('plotter.inspector.fig.trace')}
                  value={miniFft.traceId ?? ''}
                  onChange={(v) => up({ miniFft: { ...miniFft, traceId: v || null } })}
                  options={[['', t('plotter.inspector.fig.firstVisible')] as const, ...analog.map((tr) => [tr.config.id, tr.config.label] as const)]}
                />
              </Field>
            </>
          )}
        </>
      )}

      {groups.includes('waterfall') && (
        <Field label={t('plotter.studio.waterfallOffset')}>
          <SiNumberInput value={figure.waterfallOffset ?? 0} step={0.5} testId="plotter-waterfall-offset" onCommit={(v) => up({ waterfallOffset: v ?? 0 })} />
        </Field>
      )}

      {groups.includes('decoders') && (
        <>
          <Row>
            <button
              type="button"
              className={styles.toolBtn}
              data-testid="plotter-add-decoder"
              disabled={traces.length === 0}
              onClick={() => {
                const rx = traces[0]?.config.id ?? '';
                up({ decoders: [...decoders, { id: `dec_${Date.now().toString(36)}`, protocol: 'uart', label: `UART ${decoders.length + 1}`, enabled: true, subplot: 0, baudRate: 115200, channels: { rx, clk: traces[1]?.config.id ?? rx } }] });
              }}
            >
              <Plus size={12} /> {t('plotter.studio.addDecoder')}
            </button>
          </Row>
          {decoders.map((dec, n) => (
            <div key={dec.id} className={ins.figurePart} data-testid="plotter-decoder">
              <Field label={t('plotter.inspector.fig.decoderN').replace('{n}', String(n + 1))} group>
                <PlSelect ariaLabel={t('plotter.inspector.fig.protocol')} value={dec.protocol} onChange={(v) => setDecoder(dec.id, { protocol: v })} options={PROTOCOLS} />
                <button type="button" className={styles.iconBtn} aria-label={t('plotter.inspector.delete')} onClick={() => up({ decoders: decoders.filter((d) => d.id !== dec.id) })}>
                  <Trash2 size={12} />
                </button>
              </Field>
              <Field label={t('plotter.inspector.fig.dataRx')}>
                <PlSelect ariaLabel={t('plotter.inspector.fig.dataRx')} value={dec.channels.rx ?? ''} onChange={(v) => setDecoder(dec.id, { channels: { ...dec.channels, rx: v } })} options={traceOpts} />
              </Field>
              {dec.protocol === 'spi' || dec.protocol === 'i2c' ? (
                <Field label={t('plotter.inspector.fig.clk')}>
                  <PlSelect ariaLabel={t('plotter.inspector.fig.clk')} value={dec.channels.clk ?? ''} onChange={(v) => setDecoder(dec.id, { channels: { ...dec.channels, clk: v } })} options={traceOpts} />
                </Field>
              ) : (
                <Field label={t('plotter.inspector.fig.baud')}>
                  <SiNumberInput value={dec.baudRate ?? 115200} min={300} step={9600} onCommit={(v) => v !== null && setDecoder(dec.id, { baudRate: Math.max(100, v) })} />
                </Field>
              )}
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export function FigureAdvanced({ p }: { p: InspectorProps }) {
  const { t } = useI18n();
  const { figure, onUpdateFigure: up } = p;
  const [spanFrom, setSpanFrom] = useState('');
  const [spanTo, setSpanTo] = useState('');
  const [spanLabel, setSpanLabel] = useState('');
  const [refVal, setRefVal] = useState('0');
  const [refLabel, setRefLabel] = useState('');

  const addSpan = (orientation: 'v' | 'h') => {
    const a = parseEngNumber(spanFrom);
    const b = parseEngNumber(spanTo);
    if (a === null || b === null || a === b) return;
    const lo = Math.min(a, b);
    const hi = Math.max(a, b);
    const item: ShadedSpanItem = { id: `sp_${Date.now()}`, orientation, min: lo, max: hi, label: spanLabel.trim() || `${formatEng(lo)}–${formatEng(hi)}`, color: '#2563eb', opacity: 0.16, followCursors: false, subplot: 0 };
    up({ spans: [...figure.spans, item] });
    p.onSelectSpan(item.id);
    setSpanLabel('');
  };
  const addRef = (orientation: 'h' | 'v') => {
    const v = parseEngNumber(refVal);
    if (v === null) return;
    up({ refLines: [...figure.refLines, { id: `ref_${Date.now()}`, orientation, value: v, label: refLabel.trim() || `${orientation === 'h' ? 'y' : 'x'} = ${formatEng(v)}`, color: '#64748b', subplot: 0, yAxis: 'left' }] });
    setRefLabel('');
  };
  const mono = `${styles.input} ${styles.inputMono}`;

  return (
    <div className={ins.figurePart}>
      <Field label={t('plotter.inspector.fig.addSpan')} group>
        <input type="text" className={mono} aria-label={t('plotter.inspector.from')} placeholder={`${t('plotter.inspector.from')} (2u)`} value={spanFrom} onChange={(e) => setSpanFrom(e.target.value)} />
        <input type="text" className={mono} aria-label={t('plotter.inspector.to')} placeholder={`${t('plotter.inspector.to')} (5u)`} value={spanTo} onChange={(e) => setSpanTo(e.target.value)} />
      </Field>
      <Field label={t('plotter.inspector.label')}>
        <input type="text" className={styles.input} placeholder="Ringing" value={spanLabel} onChange={(e) => setSpanLabel(e.target.value)} />
      </Field>
      <Row>
        <button type="button" className={styles.toolBtn} data-testid="plotter-figure-add-vspan" onClick={() => addSpan('v')}><Plus size={12} /> {t('plotter.style.addVSpan')}</button>
        <button type="button" className={styles.toolBtn} data-testid="plotter-figure-add-hspan" onClick={() => addSpan('h')}><Plus size={12} /> {t('plotter.style.addHSpan')}</button>
      </Row>
      {figure.spans.length > 0 && (
        <div className={styles.refLineList}>
          {figure.spans.map((sp) => (
            <span key={sp.id} className={styles.refLinePill}>
              <button type="button" className={styles.presetApplyLink} onClick={() => p.onSelectSpan(sp.id)}>
                {sp.followCursors ? `A↔B (${sp.label || 'auto'})` : `${sp.orientation === 'v' ? 'axvspan' : 'axhspan'} [${formatEng(sp.min)}, ${formatEng(sp.max)}]${sp.label ? ` (${sp.label})` : ''}`}
              </button>
              <button type="button" className={styles.iconBtn} aria-label={t('plotter.inspector.delete')} onClick={() => up({ spans: figure.spans.filter((s) => s.id !== sp.id) })}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

      <Field label={t('plotter.inspector.fig.refLine')}>
        <input type="text" className={mono} data-testid="plotter-figure-ref-value" aria-label={t('plotter.inspector.value')} placeholder="3.3, 10k" value={refVal} onChange={(e) => setRefVal(e.target.value)} />
      </Field>
      <Field label={t('plotter.inspector.label')}>
        <input type="text" className={styles.input} placeholder="-3 dB, f0" value={refLabel} onChange={(e) => setRefLabel(e.target.value)} />
      </Field>
      <Row>
        <button type="button" className={styles.toolBtn} data-testid="plotter-figure-add-hline" onClick={() => addRef('h')}><Plus size={12} /> {t('plotter.style.addHLine')}</button>
        <button type="button" className={styles.toolBtn} data-testid="plotter-figure-add-vline" onClick={() => addRef('v')}><Plus size={12} /> {t('plotter.style.addVLine')}</button>
      </Row>
      {figure.refLines.length > 0 && (
        <div className={styles.refLineList}>
          {figure.refLines.map((rl) => (
            <span key={rl.id} className={styles.refLinePill}>
              {rl.orientation === 'h' ? 'y' : 'x'}={formatEng(rl.value)} ({rl.label})
              <button type="button" className={styles.iconBtn} aria-label={t('plotter.inspector.delete')} onClick={() => up({ refLines: figure.refLines.filter((r) => r.id !== rl.id) })}>
                <X size={11} />
              </button>
            </span>
          ))}
        </div>
      )}

    </div>
  );
}
