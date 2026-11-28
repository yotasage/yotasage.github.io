// Curated starter presets workspace for the Stimulus Generator.
import { createStimulusPresets } from '../../lib/stimulus/presets';
import type { StimulusConfig } from '../../lib/stimulus/types';
import { useI18n } from '../../lib/ui/i18n';
import type { TranslationKey } from '../../lib/ui/translations';
import styles from '../../styles/Stimulus.module.css';

export interface ExamplesWorkspaceProps {
  onSelectPreset: (config: StimulusConfig) => void;
}

export default function ExamplesWorkspace({ onSelectPreset }: ExamplesWorkspaceProps) {
  const { t } = useI18n();
  const presets = createStimulusPresets();

  return (
    <section className={styles.card} aria-labelledby="stim-ex-title">
      <div className={styles.sectionHeader}>
        <h2 id="stim-ex-title" className={styles.sectionTitle}>
          {t('stim.ex.title')}
        </h2>
        <p className={styles.sectionLead}>{t('stim.ex.subtitle')}</p>
      </div>

      <div className={styles.presetGrid}>
        {presets.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={styles.presetCard}
            onClick={() => onSelectPreset(preset.config)}
          >
            <span className={styles.presetTag}>{preset.tag}</span>
            <h3 className={styles.presetTitle}>
              {t(`stim.ex.${preset.id}.title` as TranslationKey)}
            </h3>
            <p className={styles.presetDesc}>
              {t(`stim.ex.${preset.id}.desc` as TranslationKey)}
            </p>
            <span className={styles.presetAction}>{t('stim.ex.load')}</span>
          </button>
        ))}
      </div>
    </section>
  );
}
