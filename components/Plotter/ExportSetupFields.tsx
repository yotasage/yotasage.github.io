import { useEffect, useState } from 'react';
import {
  EXPORT_PRESET_IDS,
  type ExportPresetId,
  type ExportSetup,
  SETUP_LIMITS,
  SIZE_UNITS,
  type SetupLayout,
  type SizeUnit,
  editSetup,
  formatSize,
  isDefaultSetup,
  parseSize,
  presetSetup,
} from '../../lib/plotter/exportPresets';
import { isPubFontId } from '../../lib/plotter/fonts/registry';
import { useI18n } from '../../lib/ui/i18n';
import styles from '../../styles/Plotter.module.css';
import studio from '../../styles/PlotterStudio.module.css';

/**
 * The Export dialog's publication setup (E3b): the preset, the printed size in pt, in or mm, the text size and line
 * width in points, the text font and the PNG's DPI. Any edit makes the setup Custom (unless it is a preset's own
 * values); Reset goes back to the default (No forced modes). Values are committed on Enter or when a field is left.
 */
export default function ExportSetupFields({
  setup,
  layout,
  showDpi,
  onChange,
}: {
  setup: ExportSetup;
  layout: SetupLayout;
  showDpi: boolean;
  onChange: (s: ExportSetup) => void;
}) {
  const { t } = useI18n();
  const edit = (patch: Partial<Omit<ExportSetup, 'preset'>>) => onChange(editSetup(setup, patch));
  const u = setup.unit;
  return (
    <div className={studio.setupBox} data-testid="export-setup">
      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="export-size-preset">
          {t('plotter.export.preset')}
        </label>
        <select
          id="export-size-preset"
          className={styles.select}
          value={setup.preset}
          onChange={(e) => {
            const id = e.target.value as ExportPresetId;
            if (id === 'custom') onChange({ ...setup, preset: 'custom' });
            else onChange(presetSetup(id));
          }}
        >
          {EXPORT_PRESET_IDS.map((id) => (
            <option key={id} value={id}>
              {t(`plotter.export.preset.${id}`)}
            </option>
          ))}
        </select>
      </div>

      <div className={studio.setupRow}>
        <NumField
          id="export-width"
          label={`${t('plotter.export.width')} (${u})`}
          value={formatSize(setup.widthPt, u)}
          onCommit={(text) => {
            const v = parseSize(text, u);
            if (v !== null) edit({ widthPt: v });
          }}
        />
        <NumField
          id="export-height"
          label={`${t('plotter.export.height')} (${u})`}
          value={setup.heightPt === null ? '' : formatSize(setup.heightPt, u)}
          placeholder={`${formatSize(layout.heightPt, u)} ${t('plotter.export.auto')}`}
          onCommit={(text) => {
            if (!text.trim()) return edit({ heightPt: null });
            const v = parseSize(text, u);
            if (v !== null) edit({ heightPt: v });
          }}
        />
        <div className={styles.field}>
          <label className={styles.fieldLabel} htmlFor="export-unit">
            {t('plotter.export.unit')}
          </label>
          <select id="export-unit" className={styles.select} value={u} onChange={(e) => edit({ unit: e.target.value as SizeUnit })}>
            {SIZE_UNITS.map((x) => (
              <option key={x} value={x}>
                {x}
              </option>
            ))}
          </select>
        </div>
      </div>

      <div className={studio.setupRow}>
        <NumField
          id="export-text-pt"
          label={t('plotter.export.textPt')}
          value={setup.textPt === null ? '' : String(setup.textPt)}
          placeholder={t('plotter.export.own')}
          title={t('plotter.export.textPtNote')}
          onCommit={(text) => {
            if (!text.trim()) return edit({ textPt: null });
            const v = Number(text.replace(',', '.'));
            if (Number.isFinite(v) && v > 0) edit({ textPt: v });
          }}
        />
        <NumField
          id="export-line-pt"
          label={t('plotter.export.linePt')}
          value={setup.lineWidthPt === null ? '' : String(setup.lineWidthPt)}
          placeholder={t('plotter.export.own')}
          title={t('plotter.export.linePtNote')}
          onCommit={(text) => {
            if (!text.trim()) return edit({ lineWidthPt: null });
            const v = Number(text.replace(',', '.'));
            if (Number.isFinite(v) && v > 0) edit({ lineWidthPt: v });
          }}
        />
        {showDpi ? (
          <NumField
            id="export-dpi"
            label="DPI"
            value={String(setup.dpi)}
            title={t('plotter.export.dpiNote', { min: SETUP_LIMITS.dpi[0], max: SETUP_LIMITS.dpi[1] })}
            onCommit={(text) => {
              const v = Math.round(Number(text));
              if (Number.isFinite(v) && v > 0) edit({ dpi: v });
            }}
          />
        ) : (
          <span />
        )}
      </div>

      <div className={styles.field}>
        <label className={styles.fieldLabel} htmlFor="export-pub-font">
          {t('plotter.export.font')}
        </label>
        <select
          id="export-pub-font"
          className={styles.select}
          value={setup.pubFont}
          title={t('plotter.export.fontNote')}
          onChange={(e) => edit({ pubFont: isPubFontId(e.target.value) ? e.target.value : '' })}
        >
          <option value="">{t('plotter.export.fontTheme')}</option>
          <option value="stix">{t('plotter.export.fontStix')}</option>
          <option value="cmu">{t('plotter.export.fontCmu')}</option>
        </select>
      </div>

      {!isDefaultSetup(setup) && (
        <button type="button" className={`${styles.toolBtn} ${studio.setupReset}`} data-testid="export-setup-reset" onClick={() => onChange({ ...presetSetup('screen'), unit: setup.unit })}>
          {t('plotter.export.reset')}
        </button>
      )}
    </div>
  );
}

/** A text field holding a number: typed freely, committed on Enter or blur, shown again from the setup. */
function NumField({
  id,
  label,
  value,
  placeholder,
  title,
  onCommit,
}: {
  id: string;
  label: string;
  value: string;
  placeholder?: string;
  title?: string;
  onCommit: (text: string) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  useEffect(() => setDraft(null), [value]);
  const commit = () => {
    if (draft !== null && draft !== value) onCommit(draft);
    setDraft(null);
  };
  return (
    <div className={styles.field}>
      <label className={styles.fieldLabel} htmlFor={id}>
        {label}
      </label>
      <input
        id={id}
        type="text"
        inputMode="decimal"
        className={styles.input}
        value={draft ?? value}
        placeholder={placeholder}
        title={title}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => {
          if (e.key === 'Enter') commit();
        }}
      />
    </div>
  );
}
