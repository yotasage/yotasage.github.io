// Parallel per-bit DAC stream export configuration controls.
import type { ExtractedBitStreams } from '../../lib/stimulus/bitstream';
import type {
  BitEncoding,
  BitOrder,
  BitStreamOptions,
  ExportFormatId,
  StimulusStats,
} from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import SiInput from './SiInput';
import styles from '../../styles/Stimulus.module.css';

const BIT_WIDTH_CHOICES = [4, 6, 8, 10, 12, 14, 16, 18, 20, 24] as const;

export interface BitStreamControlsProps {
  format: Exclude<ExportFormatId, 'wav'>;
  stats: StimulusStats;
  bitOptions: BitStreamOptions;
  extracted: ExtractedBitStreams;
  onChange: (next: BitStreamOptions) => void;
}

export default function BitStreamControls({
  format,
  stats,
  bitOptions,
  extracted,
  onChange,
}: BitStreamControlsProps) {
  const { t } = useI18n();

  function patch(partial: Partial<BitStreamOptions>) {
    onChange({ ...bitOptions, ...partial });
  }

  return (
    <div className={styles.bitConfigBox}>
      <div className={styles.exportGrid} style={{ marginTop: 0 }}>
        <label className={styles.field} htmlFor="exp-bit-width">
          <span className={styles.fieldLabel}>{t('stim.exp.bitWidth')}</span>
          <select
            id="exp-bit-width"
            className={styles.select}
            value={bitOptions.bitWidth === 'auto' ? 'auto' : String(bitOptions.bitWidth)}
            onChange={(e) => {
              const raw = e.target.value;
              patch({ bitWidth: raw === 'auto' ? 'auto' : Number(raw) });
            }}
          >
            <option value="auto">
              {t('stim.exp.bitWidthAuto', { bits: stats.requiredBits })}
            </option>
            {BIT_WIDTH_CHOICES.map((w) => (
              <option key={w} value={String(w)}>
                {w}-bit
              </option>
            ))}
          </select>
        </label>

        <label className={styles.field} htmlFor="exp-bit-encoding">
          <span className={styles.fieldLabel}>{t('stim.exp.bitEncoding')}</span>
          <select
            id="exp-bit-encoding"
            className={styles.select}
            value={bitOptions.encoding}
            onChange={(e) => patch({ encoding: e.target.value as BitEncoding })}
          >
            <option value="unsigned">{t('stim.exp.encUnsigned')}</option>
            <option value="twos-complement">{t('stim.exp.encTwos')}</option>
            <option value="offset-binary">{t('stim.exp.encOffset')}</option>
          </select>
        </label>

        <label className={styles.field} htmlFor="exp-bit-order">
          <span className={styles.fieldLabel}>{t('stim.exp.bitOrder')}</span>
          <select
            id="exp-bit-order"
            className={styles.select}
            value={bitOptions.bitOrder}
            onChange={(e) => patch({ bitOrder: e.target.value as BitOrder })}
          >
            <option value="lsb-first">{t('stim.exp.orderLsb')}</option>
            <option value="msb-first">{t('stim.exp.orderMsb')}</option>
          </select>
        </label>

        <label className={styles.field} htmlFor="exp-bit-prefix">
          <span className={styles.fieldLabel}>{t('stim.exp.bitPrefix')}</span>
          <input
            id="exp-bit-prefix"
            type="text"
            maxLength={8}
            className={styles.input}
            value={bitOptions.bitPrefix}
            onChange={(e) => patch({ bitPrefix: e.target.value })}
          />
        </label>

        {format !== 'spice' && (
          <label className={styles.field} htmlFor="exp-bit-units">
            <span className={styles.fieldLabel}>{t('stim.exp.bitUnits')}</span>
            <select
              id="exp-bit-units"
              className={styles.select}
              value={bitOptions.outputUnits}
              onChange={(e) =>
                patch({ outputUnits: e.target.value as BitStreamOptions['outputUnits'] })
              }
            >
              <option value="bits">{t('stim.exp.bitUnitsBits')}</option>
              <option value="volts">{t('stim.exp.bitUnitsVolts')}</option>
            </select>
          </label>
        )}

        {(format === 'spice' || bitOptions.outputUnits === 'volts') && (
          <>
            <label className={styles.field} htmlFor="exp-bit-vlow">
              <span className={styles.fieldLabel}>{t('stim.exp.bitVlow')}</span>
              <input
                id="exp-bit-vlow"
                type="number"
                step="0.1"
                className={styles.input}
                value={bitOptions.vLow}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) patch({ vLow: v });
                }}
              />
            </label>

            <label className={styles.field} htmlFor="exp-bit-vhigh">
              <span className={styles.fieldLabel}>{t('stim.exp.bitVhigh')}</span>
              <input
                id="exp-bit-vhigh"
                type="number"
                step="0.1"
                className={styles.input}
                value={bitOptions.vHigh}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v)) patch({ vHigh: v });
                }}
              />
            </label>
          </>
        )}

        {format === 'spice' && (
          <label className={styles.field} htmlFor="exp-bit-edge">
            <span className={styles.fieldLabel}>{t('stim.exp.bitEdge')}</span>
            <SiInput
              id="exp-bit-edge"
              value={bitOptions.edgeTimeSec}
              unit="s"
              min={0}
              allowZero
              onChange={(edgeTimeSec) => patch({ edgeTimeSec })}
            />
          </label>
        )}

        {format === 'csv' && (
          <label className={styles.checkLabel} style={{ alignSelf: 'end', paddingBottom: 6 }}>
            <input
              type="checkbox"
              checked={bitOptions.includeCodeColumn}
              onChange={(e) => patch({ includeCodeColumn: e.target.checked })}
            />
            <span>{t('stim.exp.bitIncludeCode')}</span>
          </label>
        )}
      </div>

      {!stats.isInteger && (
        <span className={styles.fieldHint}>{t('stim.exp.bitRoundNotice')}</span>
      )}

      {extracted.overflowCount > 0 && (
        <div className={styles.warnBanner} style={{ marginTop: 0 }}>
          {t('stim.exp.bitOverflowWarn', {
            n: extracted.overflowCount,
            min: extracted.minRepresentable,
            max: extracted.maxRepresentable,
            bits: extracted.bitWidth,
            encoding: extracted.encoding,
          })}
        </div>
      )}
    </div>
  );
}
