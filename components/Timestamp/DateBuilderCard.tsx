import React from 'react';

import {
  CURATED_TIMEZONES,
  epochNsToZonedParts,
  formatOffsetUtcLabel,
  getSupportedTimezones,
  zonedPartsToEpochNs,
} from '../../lib/timestamp/timezone';
import { useI18n } from '../../lib/ui/i18n';
import { NumberInput } from '../UI/Fields';
import styles from '../../styles/Timestamp.module.css';

interface DateBuilderCardProps {
  epochNs: bigint;
  selectedZone: string;
  localZone: string;
  onZoneChange: (tz: string) => void;
  onEpochChange: (nextEpochNs: bigint) => void;
}

// The parts as the visitor last set them: numbers, so that a date that does not exist (31 February) stays in the
// fields with its note until another part is changed, and nothing is written back into a field while it is typed in.
interface DraftFields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
}

function partsToDraft(epochNs: bigint, zone: string): DraftFields {
  const p = epochNsToZonedParts(epochNs, zone);
  return { year: p.year, month: p.month, day: p.day, hour: p.hour, minute: p.minute, second: p.second, ms: Math.floor(p.nanosecond / 1_000_000) };
}

const pad2 = (v: number) => String(v).padStart(2, '0');
const pad3 = (v: number) => String(v).padStart(3, '0');

export default function DateBuilderCard({
  epochNs,
  selectedZone,
  localZone,
  onZoneChange,
  onEpochChange,
}: DateBuilderCardProps) {
  const { t } = useI18n();
  const [timezones, setTimezones] = React.useState<readonly string[]>(CURATED_TIMEZONES);

  React.useEffect(() => {
    setTimezones(getSupportedTimezones());
  }, []);

  const zonedParts = React.useMemo(
    () => epochNsToZonedParts(epochNs, selectedZone),
    [epochNs, selectedZone],
  );

  const [draft, setDraft] = React.useState<DraftFields>(() => partsToDraft(epochNs, selectedZone));
  const [invalidBuilder, setInvalidBuilder] = React.useState(false);

  // Sync builder draft whenever external epochNs or selectedZone changes
  const epochKey = epochNs.toString();
  React.useEffect(() => {
    setDraft(partsToDraft(epochNs, selectedZone));
    setInvalidBuilder(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [epochKey, selectedZone]);

  const handleFieldChange = (field: keyof DraftFields, value: number) => {
    const nextDraft = { ...draft, [field]: value };
    setDraft(nextDraft);
    const { year, month, day, hour, minute, second, ms } = nextDraft;

    const subMsNs = zonedParts.nanosecond % 1_000_000;
    const computed = zonedPartsToEpochNs(
      {
        year,
        month,
        day,
        hour,
        minute,
        second,
        nanosecond: ms * 1_000_000 + subMsNs,
      },
      selectedZone,
    );

    if (computed === null) {
      setInvalidBuilder(true);
      return;
    }

    setInvalidBuilder(false);
    onEpochChange(computed);
  };

  return (
    <section className={styles.card} aria-labelledby="ts-builder-heading">
      <div className={styles.cardHeader}>
        <div>
          <h2 id="ts-builder-heading" className={styles.cardTitle}>
            {t('ts.builder.title')}
          </h2>
          <p className={styles.cardSub}>{t('ts.builder.sub')}</p>
        </div>
      </div>

      <div className={styles.tzBar}>
        <label htmlFor="ts-builder-tz" className={styles.fieldLabel}>
          {t('ts.builder.timezone')}
        </label>
        <select
          id="ts-builder-tz"
          className={styles.selectInput}
          value={selectedZone}
          onChange={(e) => onZoneChange(e.target.value)}
        >
          {timezones.map((tz) => (
            <option key={tz} value={tz}>
              {tz}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={styles.buttonSmall}
          onClick={() => onZoneChange('UTC')}
          disabled={selectedZone === 'UTC'}
        >
          {t('ts.builder.useUtc')}
        </button>
        {localZone !== 'UTC' && (
          <button
            type="button"
            className={styles.buttonSmall}
            onClick={() => onZoneChange(localZone)}
            disabled={selectedZone === localZone}
          >
            {t('ts.builder.useLocal', { tz: localZone })}
          </button>
        )}
      </div>

      <div className={styles.fieldsGrid}>
        <div className={styles.field}>
          <label htmlFor="ts-b-year" className={styles.fieldLabel}>
            {t('ts.builder.year')}
          </label>
          <NumberInput integer id="ts-b-year" min={-9999} max={9999} className={styles.numInput} value={draft.year} onChange={(v) => handleFieldChange('year', v)} />
        </div>
        <div className={styles.field}>
          <label htmlFor="ts-b-month" className={styles.fieldLabel}>
            {t('ts.builder.month')}
          </label>
          <NumberInput integer id="ts-b-month" min={1} max={12} className={styles.numInput} value={draft.month} onChange={(v) => handleFieldChange('month', v)} format={pad2} />
        </div>
        <div className={styles.field}>
          <label htmlFor="ts-b-day" className={styles.fieldLabel}>
            {t('ts.builder.day')}
          </label>
          <NumberInput integer id="ts-b-day" min={1} max={31} className={styles.numInput} value={draft.day} onChange={(v) => handleFieldChange('day', v)} format={pad2} />
        </div>
      </div>

      <div className={styles.fieldsGridTime}>
        <div className={styles.field}>
          <label htmlFor="ts-b-hour" className={styles.fieldLabel}>
            {t('ts.builder.hour')}
          </label>
          <NumberInput integer id="ts-b-hour" min={0} max={23} className={styles.numInput} value={draft.hour} onChange={(v) => handleFieldChange('hour', v)} format={pad2} />
        </div>
        <div className={styles.field}>
          <label htmlFor="ts-b-min" className={styles.fieldLabel}>
            {t('ts.builder.minute')}
          </label>
          <NumberInput integer id="ts-b-min" min={0} max={59} className={styles.numInput} value={draft.minute} onChange={(v) => handleFieldChange('minute', v)} format={pad2} />
        </div>
        <div className={styles.field}>
          <label htmlFor="ts-b-sec" className={styles.fieldLabel}>
            {t('ts.builder.second')}
          </label>
          <NumberInput integer id="ts-b-sec" min={0} max={59} className={styles.numInput} value={draft.second} onChange={(v) => handleFieldChange('second', v)} format={pad2} />
        </div>
        <div className={styles.field}>
          <label htmlFor="ts-b-ms" className={styles.fieldLabel}>
            {t('ts.builder.ms')}
          </label>
          <NumberInput integer id="ts-b-ms" min={0} max={999} className={styles.numInput} value={draft.ms} onChange={(v) => handleFieldChange('ms', v)} format={pad3} />
        </div>
      </div>

      {invalidBuilder && (
        <p className={styles.errorBanner} role="alert">
          {t('ts.error.builderInvalid')}
        </p>
      )}

      <p className={styles.offsetNote}>
        {t('ts.builder.offsetNote', {
          offset: formatOffsetUtcLabel(zonedParts.offsetMinutes),
          abbr: zonedParts.tzAbbr,
        })}
      </p>
    </section>
  );
}
