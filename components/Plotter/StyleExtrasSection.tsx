import { Bookmark, Plus, Trash2 } from './StudioIcons';
import {
  EyePaletteId,
  EyeRenderStyle,
  FigureConfig,
  ProtocolKind,
} from '../../lib/plotter/types';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';
import SiNumberInput from './SiNumberInput';
import type { PageTrace } from '../../lib/plotter/traceResolve';

interface StyleExtrasSectionProps {
  figure: FigureConfig;
  traces: PageTrace[];
  onUpdateFigure: (patch: Partial<FigureConfig>) => void;
  /** mode: eye, mini-FFT and waterfall, decoders; advanced: view bookmarks (U2a: the Inspector's sections). */
  part: 'mode' | 'advanced';
}

export default function StyleExtrasSection({
  figure,
  traces,
  onUpdateFigure,
  part,
}: StyleExtrasSectionProps) {
  const { t } = useI18n();
  const eyeStyle: EyeRenderStyle = figure.eye.renderStyle ?? 'persistence';
  const eyePalette: EyePaletteId = figure.eye.palette ?? 'phosphor';
  const eyeMask = figure.eye.mask ?? { enabled: false, marginX: 0.25, marginY: 0.25 };
  const miniFft = figure.miniFft ?? { enabled: false, window: 'full' as const };
  const decoders = figure.decoders ?? [];
  const bookmarks = figure.bookmarks ?? [];

  const handleAddDecoder = () => {
    const firstId = traces[0]?.config.id ?? '';
    const secondId = traces[1]?.config.id ?? firstId;
    const next = {
      id: `dec_${Date.now().toString(36)}`,
      protocol: 'uart' as ProtocolKind,
      label: `UART ${decoders.length + 1}`,
      enabled: true,
      subplot: 0,
      baudRate: 115200,
      channels: { rx: firstId, clk: secondId },
    };
    onUpdateFigure({ decoders: [...decoders, next] });
  };

  const handleSaveBookmark = () => {
    const name = `View ${bookmarks.length + 1}`;
    const next = {
      id: `bm_${Date.now().toString(36)}`,
      name,
      xLim: figure.xLim ? ([...figure.xLim] as [number, number]) : null,
      yLeftLim: figure.yLeftLim ? ([...figure.yLeftLim] as [number, number]) : null,
      yRightLim: figure.yRightLim ? ([...figure.yRightLim] as [number, number]) : null,
    };
    onUpdateFigure({ bookmarks: [...bookmarks, next] });
  };

  if (part === 'advanced') {
    return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {/* View Bookmarks */}
      <div className={studio.inspectorSection}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h4 className={studio.inspectorTitle}>{t('plotter.studio.bookmarks')}</h4>
          <button
            type="button"
            className={styles.toolBtn}
            onClick={handleSaveBookmark}
          >
            <Bookmark size={12} /> {t('plotter.studio.saveBookmark')}
          </button>
        </div>
        {bookmarks.length > 0 && (
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem' }}>
            {bookmarks.map((bm) => (
              <div
                key={bm.id}
                style={{ display: 'inline-flex', alignItems: 'center', gap: '2px' }}
              >
                <button
                  type="button"
                  className={styles.toolBtn}
                  onClick={() =>
                    onUpdateFigure({
                      xLim: bm.xLim,
                      yLeftLim: bm.yLeftLim,
                      yRightLim: bm.yRightLim,
                    })
                  }
                >
                  {bm.name}
                </button>
                <button
                  type="button"
                  className={styles.iconBtn}
                  aria-label={t('plotter.annot.delete')}
                  onClick={() =>
                    onUpdateFigure({ bookmarks: bookmarks.filter((x) => x.id !== bm.id) })
                  }
                >
                  <Trash2 size={11} />
                </button>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
      {/* Eye Diagram Render Style & Mask Compliance */}
      {figure.mode === 'eye' && (
        <div className={studio.inspectorSection}>
          <h4 className={studio.inspectorTitle}>{t('plotter.studio.eyeStyle')}</h4>
          <div className={studio.inspectorGrid2}>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>{t('plotter.studio.eyeStyle')}</span>
              <select
                className={styles.select}
                data-testid="plotter-eye-render-style"
                value={eyeStyle}
                onChange={(e) =>
                  onUpdateFigure({
                    eye: { ...figure.eye, renderStyle: e.target.value as EyeRenderStyle },
                  })
                }
              >
                <option value="persistence">{t('plotter.studio.eyePersistence')}</option>
                <option value="uniform">{t('plotter.studio.eyeUniform')}</option>
              </select>
            </label>
            {eyeStyle === 'persistence' && (
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>{t('plotter.studio.eyePalette')}</span>
                <select
                  className={styles.select}
                  data-testid="plotter-eye-palette"
                  value={eyePalette}
                  onChange={(e) =>
                    onUpdateFigure({
                      eye: { ...figure.eye, palette: e.target.value as EyePaletteId },
                    })
                  }
                >
                  <option value="phosphor">Phosphor</option>
                  <option value="viridis">Viridis</option>
                  <option value="thermal">Thermal</option>
                  <option value="ice">Ice</option>
                </select>
              </label>
            )}
          </div>
          <label className={styles.checkLabel}>
            <input
              type="checkbox"
              data-testid="plotter-eye-mask-toggle"
              checked={eyeMask.enabled}
              onChange={(e) =>
                onUpdateFigure({
                  eye: { ...figure.eye, mask: { ...eyeMask, enabled: e.target.checked } },
                })
              }
            />
            <span>{t('plotter.studio.eyeMask')}</span>
          </label>
          {eyeMask.enabled && (
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>{t('plotter.studio.eyeMaskWidth')}</span>
                <SiNumberInput
                  value={eyeMask.marginX}
                  min={0.05}
                  max={0.48}
                  step={0.02}
                  onCommit={(v) =>
                    v !== null &&
                    onUpdateFigure({ eye: { ...figure.eye, mask: { ...eyeMask, marginX: v } } })
                  }
                />
              </label>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>{t('plotter.studio.eyeMaskHeight')}</span>
                <SiNumberInput
                  value={eyeMask.marginY}
                  min={0.05}
                  max={0.48}
                  step={0.02}
                  onCommit={(v) =>
                    v !== null &&
                    onUpdateFigure({ eye: { ...figure.eye, mask: { ...eyeMask, marginY: v } } })
                  }
                />
              </label>
            </div>
          )}
        </div>
      )}

      {/* Live Docked Mini-FFT & Waterfall Stack */}
      <div className={studio.inspectorSection}>
        <h4 className={studio.inspectorTitle}>{t('plotter.studio.miniFft')}</h4>
        <label className={styles.checkLabel}>
          <input
            type="checkbox"
            data-testid="plotter-mini-fft-toggle"
            checked={miniFft.enabled}
            onChange={(e) =>
              onUpdateFigure({
                miniFft: { ...miniFft, enabled: e.target.checked },
              })
            }
          />
          <span>{t('plotter.studio.miniFft')}</span>
        </label>
        {miniFft.enabled && (
          <div className={studio.inspectorGrid2}>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>Window</span>
              <select
                className={styles.select}
                value={miniFft.window}
                onChange={(e) =>
                  onUpdateFigure({
                    miniFft: { ...miniFft, window: e.target.value as 'full' | 'cursors' },
                  })
                }
              >
                <option value="full">{t('plotter.studio.miniFftFull')}</option>
                <option value="cursors">{t('plotter.studio.miniFftCursors')}</option>
              </select>
            </label>
            <label className={studio.inspectorField}>
              <span className={studio.inspectorFieldLabel}>Trace</span>
              <select
                className={styles.select}
                value={miniFft.traceId ?? ''}
                onChange={(e) =>
                  onUpdateFigure({
                    miniFft: { ...miniFft, traceId: e.target.value || null },
                  })
                }
              >
                <option value="">First visible</option>
                {traces
                  .filter((tr) => tr.kind === 'analog')
                  .map((tr) => (
                    <option key={tr.config.id} value={tr.config.id}>
                      {tr.config.label}
                    </option>
                  ))}
              </select>
            </label>
          </div>
        )}
        <label className={studio.inspectorField}>
          <span className={studio.inspectorFieldLabel}>{t('plotter.studio.waterfallOffset')}</span>
          <SiNumberInput
            value={figure.waterfallOffset ?? 0}
            step={0.5}
            onCommit={(v) => onUpdateFigure({ waterfallOffset: v ?? 0 })}
          />
        </label>
      </div>

      {/* Protocol Decoders */}
      <div className={studio.inspectorSection}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
          <h4 className={studio.inspectorTitle}>{t('plotter.studio.protocolDecoders')}</h4>
          <button
            type="button"
            className={styles.toolBtn}
            onClick={handleAddDecoder}
            disabled={traces.length === 0}
          >
            <Plus size={12} /> {t('plotter.studio.addDecoder')}
          </button>
        </div>
        {decoders.map((dec) => (
          <div
            key={dec.id}
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '0.3rem',
              padding: '0.4rem',
              borderRadius: '6px',
              border: '1px solid var(--pl-line)',
              background: 'var(--pl-well)',
            }}
          >
            <div style={{ display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
              <select
                className={styles.select}
                value={dec.protocol}
                onChange={(e) =>
                  onUpdateFigure({
                    decoders: decoders.map((d) =>
                      d.id === dec.id ? { ...d, protocol: e.target.value as ProtocolKind } : d
                    ),
                  })
                }
              >
                <option value="uart">UART</option>
                <option value="spi">SPI</option>
                <option value="i2c">I2C</option>
                <option value="can">CAN</option>
              </select>
              <button
                type="button"
                className={styles.iconBtn}
                aria-label={t('plotter.annot.delete')}
                onClick={() =>
                  onUpdateFigure({ decoders: decoders.filter((d) => d.id !== dec.id) })
                }
              >
                <Trash2 size={12} />
              </button>
            </div>
            <div className={studio.inspectorGrid2}>
              <label className={studio.inspectorField}>
                <span className={studio.inspectorFieldLabel}>Data / RX</span>
                <select
                  className={styles.select}
                  value={dec.channels.rx ?? ''}
                  onChange={(e) =>
                    onUpdateFigure({
                      decoders: decoders.map((d) =>
                        d.id === dec.id
                          ? { ...d, channels: { ...d.channels, rx: e.target.value } }
                          : d
                      ),
                    })
                  }
                >
                  {traces.map((tr) => (
                    <option key={tr.config.id} value={tr.config.id}>
                      {tr.config.label}
                    </option>
                  ))}
                </select>
              </label>
              {dec.protocol === 'spi' || dec.protocol === 'i2c' ? (
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>CLK / SCL</span>
                  <select
                    className={styles.select}
                    value={dec.channels.clk ?? ''}
                    onChange={(e) =>
                      onUpdateFigure({
                        decoders: decoders.map((d) =>
                          d.id === dec.id
                            ? { ...d, channels: { ...d.channels, clk: e.target.value } }
                            : d
                        ),
                      })
                    }
                  >
                    {traces.map((tr) => (
                      <option key={tr.config.id} value={tr.config.id}>
                        {tr.config.label}
                      </option>
                    ))}
                  </select>
                </label>
              ) : (
                <label className={studio.inspectorField}>
                  <span className={studio.inspectorFieldLabel}>Baud</span>
                  <SiNumberInput
                    value={dec.baudRate ?? 115200}
                    min={300}
                    step={9600}
                    onCommit={(v) =>
                      v !== null &&
                      onUpdateFigure({
                        decoders: decoders.map((d) =>
                          d.id === dec.id ? { ...d, baudRate: Math.max(100, v) } : d
                        ),
                      })
                    }
                  />
                </label>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
