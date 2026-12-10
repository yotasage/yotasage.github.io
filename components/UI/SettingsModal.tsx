import '../../lib/ui/i18nRegister/siteSettings';
import dynamic from 'next/dynamic';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useI18n } from '../../lib/ui/i18n';
import { useWideView } from '../../lib/ui/layout';
import {
  DEFAULT_MATH_SCALE,
  MATH_SCALE_PRESETS,
  MAX_MATH_SCALE,
  MIN_MATH_SCALE,
  parseMathScaleInput,
} from '../../lib/ui/mathFormat';
import { useMathSettings } from '../../lib/ui/mathSettings';
import { ExperienceMode, useExperienceMode } from '../../lib/ui/mode';
import { SettingsTabId, useSettingsModal } from '../../lib/ui/settingsModal';
import {
  applyBackupPayload,
  buildBackupPayload,
  clearAllStorage,
  clearStorageKeys,
  deleteIndexedDb,
  INDEXED_DBS,
  inspectIndexedDbs,
  type IndexedDbSummary,
  formatByteSize,
  inspectStorage,
  parseBackupPayload,
  StorageOverview,
} from '../../lib/ui/storageManager';
import { ThemePreference, useTheme } from '../../lib/ui/theme';
import { TOOL_PREFS_EVENT } from '../../lib/ui/toolPrefs';
import styles from '../../styles/SettingsModal.module.css';
import type KatexSpanComponent from '../KatexSpan';
import PillTabs, { PillTabItem } from './PillTabs';
import StorageExtras from './StorageExtras';

const KatexSpan = dynamic(
  // @ts-expect-error TS2835: node16 expects an extension that Next bundler does not resolve to .tsx.
  () => import('../KatexSpan') as Promise<{ default: typeof KatexSpanComponent }>,
  { ssr: false },
);

export interface SettingsModalProps {
  open?: boolean;
  onClose?: () => void;
  triggerRef?: React.RefObject<HTMLButtonElement | null>;
}

const PREVIEW_INLINE_TEX = '\\frac{d}{dx}\\left(\\frac{x^2 + 1}{2x}\\right) = \\frac{x^2 - 1}{2x^2}';
const PREVIEW_DISPLAY_TEX = '\\int x\\,e^{x^2}\\,dx = \\frac{e^{x^2}}{2} + C';

const THEME_OPTIONS: readonly { id: ThemePreference; labelKey: 'theme.system' | 'theme.light' | 'theme.dark' | 'theme.hc' }[] = [
  { id: 'system', labelKey: 'theme.system' },
  { id: 'light', labelKey: 'theme.light' },
  { id: 'dark', labelKey: 'theme.dark' },
  { id: 'hc', labelKey: 'theme.hc' },
];

const MODE_OPTIONS: readonly ExperienceMode[] = ['quick', 'standard', 'teaching'];

function GearIcon() {
  return (
    <svg
      width="16"
      height="16"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
    </svg>
  );
}

export default function SettingsModal(props: SettingsModalProps) {
  const ctx = useSettingsModal();
  const open = props.open ?? ctx.open;
  const onClose = props.onClose ?? ctx.closeSettingsModal;
  const triggerRef = props.triggerRef ?? ctx.triggerRef;

  const { locale, setLocale, t } = useI18n();
  const { preference, setTheme } = useTheme();
  const { mode, setMode } = useExperienceMode();
  const { wide, setWide } = useWideView();
  const {
    mathScale,
    setMathScale,
    fullSizeFractions,
    setFullSizeFractions,
    resetMathSettings,
    isDefault,
  } = useMathSettings();

  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const wasOpenRef = useRef(false);

  const [activeTab, setActiveTab] = useState<SettingsTabId>('general');
  const [customDraft, setCustomDraft] = useState<string>(String(mathScale));
  const [storageOverview, setStorageOverview] = useState<StorageOverview>({
    totalKeys: 0,
    totalBytes: 0,
    groups: [],
  });
  const [dataMessage, setDataMessage] = useState<{ kind: 'info' | 'error'; text: string } | null>(null);
  const [confirmClearAll, setConfirmClearAll] = useState(false);

  const [dbs, setDbs] = useState<IndexedDbSummary[]>([]);
  const idb = () => (typeof indexedDB === 'undefined' ? null : indexedDB);

  const refreshStorage = useCallback(() => {
    if (typeof window === 'undefined') return;
    void inspectIndexedDbs(idb()).then(setDbs, () => setDbs([]));
    try {
      setStorageOverview(inspectStorage(window.localStorage));
    } catch {
      setStorageOverview({ totalKeys: 0, totalBytes: 0, groups: [] });
    }
  }, []);

  useEffect(() => {
    setCustomDraft(String(mathScale));
  }, [mathScale, open]);

  useEffect(() => {
    if (open) {
      setActiveTab(ctx.initialTab);
      setDataMessage(null);
      setConfirmClearAll(false);
      refreshStorage();
    }
  }, [open, ctx.initialTab, refreshStorage]);

  useEffect(() => {
    if (open && activeTab === 'data') {
      refreshStorage();
    }
  }, [open, activeTab, refreshStorage]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (open) {
      if (!dialog.open) {
        dialog.showModal();
      }
      wasOpenRef.current = true;
    } else {
      if (dialog.open) {
        dialog.close();
      }
      if (wasOpenRef.current) {
        wasOpenRef.current = false;
        const trigger = triggerRef?.current;
        if (trigger && trigger.isConnected) {
          trigger.focus();
        }
      }
    }
  }, [open, triggerRef]);

  const handleDialogClose = useCallback(() => {
    if (open) onClose();
  }, [open, onClose]);

  const handleBackdropClick = useCallback(
    (event: React.MouseEvent<HTMLDialogElement>) => {
      if (event.target === dialogRef.current) {
        onClose();
      }
    },
    [onClose],
  );

  const commitCustomInput = useCallback(
    (raw: string) => {
      const parsed = parseMathScaleInput(raw);
      if (parsed !== null) {
        setMathScale(parsed);
        setCustomDraft(String(parsed));
      } else {
        setCustomDraft(String(mathScale));
      }
    },
    [mathScale, setMathScale],
  );

  const handleCustomChange = (nextRaw: string) => {
    setCustomDraft(nextRaw);
    const cleaned = nextRaw.trim().replace(/%$/, '').trim();
    if (/^\d+$/.test(cleaned)) {
      const num = Number(cleaned);
      if (num >= MIN_MATH_SCALE && num <= MAX_MATH_SCALE) {
        setMathScale(num);
      }
    }
  };

  const handleExportBackup = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const payload = buildBackupPayload(window.localStorage);
      const count = Object.keys(payload.entries).length;
      const json = JSON.stringify(payload, null, 2);
      const blob = new Blob([json], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const dateStamp = new Date().toISOString().slice(0, 10);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = `yotasage-backup-${dateStamp}.json`;
      document.body.appendChild(anchor);
      anchor.click();
      document.body.removeChild(anchor);
      URL.revokeObjectURL(url);
      setDataMessage({ kind: 'info', text: t('settings.data.exportedMsg', { count }) });
    } catch {
      setDataMessage({ kind: 'error', text: t('settings.data.importError', { reason: 'Export failed.' }) });
    }
  }, [t]);

  const handleImportFile = useCallback(
    (event: React.ChangeEvent<HTMLInputElement>) => {
      const file = event.target.files?.[0];
      event.target.value = '';
      if (!file || typeof window === 'undefined') return;

      const reader = new FileReader();
      reader.onload = () => {
        const text = typeof reader.result === 'string' ? reader.result : '';
        const parsed = parseBackupPayload(text);
        if (!parsed.ok) {
          const reason = 'error' in parsed ? parsed.error : 'Invalid backup file.';
          setDataMessage({
            kind: 'error',
            text: t('settings.data.importError', { reason }),
          });
          return;
        }
        try {
          const { written } = applyBackupPayload(window.localStorage, parsed.payload, 'merge');
          window.dispatchEvent(new Event(TOOL_PREFS_EVENT));
          refreshStorage();
          setDataMessage({ kind: 'info', text: t('settings.data.importedMsg', { count: written }) });
        } catch {
          setDataMessage({
            kind: 'error',
            text: t('settings.data.importError', { reason: 'Storage quota exceeded.' }),
          });
        }
      };
      reader.readAsText(file);
    },
    [refreshStorage, t],
  );

  const handleClearGroup = useCallback(
    (groupLabel: string, keys: readonly string[]) => {
      if (typeof window === 'undefined') return;
      const removed = clearStorageKeys(window.localStorage, keys);
      window.dispatchEvent(new Event(TOOL_PREFS_EVENT));
      refreshStorage();
      setDataMessage({
        kind: 'info',
        text: t('settings.data.clearedGroupMsg', { count: removed, group: groupLabel }),
      });
    },
    [refreshStorage, t],
  );

  const handleClearDb = useCallback(
    (groupLabel: string, name: string) => {
      void deleteIndexedDb(idb(), name).then(() => {
        refreshStorage();
        setDataMessage({ kind: 'info', text: t('settings.data.clearedDbMsg', { group: groupLabel }) });
      });
    },
    [refreshStorage, t],
  );

  const handleClearAll = useCallback(() => {
    if (typeof window === 'undefined') return;
    for (const d of INDEXED_DBS) void deleteIndexedDb(idb(), d.name);
    const removed = clearAllStorage(window.localStorage);
    window.dispatchEvent(new Event(TOOL_PREFS_EVENT));
    setConfirmClearAll(false);
    refreshStorage();
    setDataMessage({ kind: 'info', text: t('settings.data.clearedAllMsg', { count: removed }) });
  }, [refreshStorage, t]);

  const tabs = useMemo<readonly PillTabItem<SettingsTabId>[]>(
    () => [
      { id: 'general', label: t('settings.tab.general') },
      { id: 'math', label: t('settings.tab.math') },
      {
        id: 'data',
        label: t('settings.tab.data'),
        badge: storageOverview.totalKeys > 0 ? storageOverview.totalKeys : undefined,
      },
    ],
    [t, storageOverview.totalKeys],
  );

  const sliderValue = Math.min(250, Math.max(MIN_MATH_SCALE, mathScale));

  return (
    <dialog
      ref={dialogRef}
      data-ds="v2"
      className={styles.dialog}
      aria-labelledby="settings-modal-title"
      onClose={handleDialogClose}
      onClick={handleBackdropClick}
      onKeyDown={(event) => event.stopPropagation()}
    >
      {open && (
        <div className={styles.surface}>
          <header className={styles.header}>
            <div className={styles.headingGroup}>
              <span className={styles.headingIcon} aria-hidden="true">
                <GearIcon />
              </span>
              <div>
                <h2 id="settings-modal-title" className={styles.title}>
                  {t('settings.title')}
                </h2>
                <p className={styles.subtitle}>{t('settings.subtitle')}</p>
              </div>
            </div>
            <button
              type="button"
              className={styles.closeBtn}
              onClick={onClose}
              aria-label={t('common.close')}
            >
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </header>

          <div className={styles.tabBar}>
            <PillTabs<SettingsTabId>
              items={tabs}
              value={activeTab}
              onChange={(next) => {
                setActiveTab(next);
                setConfirmClearAll(false);
              }}
              ariaLabel={t('settings.tabsAria')}
              size="sm"
              idPrefix="settings"
            />
          </div>

          <div className={styles.body}>
            {activeTab === 'general' && (
              <div
                id="settings-panel-general"
                role="tabpanel"
                aria-labelledby="settings-tab-general"
                className={styles.panelStack}
              >
                <section className={styles.section} aria-labelledby="settings-theme-heading">
                  <h3 id="settings-theme-heading" className={styles.sectionTitle}>
                    {t('settings.general.themeTitle')}
                  </h3>
                  <p className={styles.sectionDesc}>{t('settings.general.themeDesc')}</p>
                  <div className={styles.choiceRow} role="group" aria-label={t('header.themeSelector')}>
                    {THEME_OPTIONS.map((opt) => {
                      const active = preference === opt.id;
                      return (
                        <button
                          key={opt.id}
                          type="button"
                          aria-pressed={active}
                          className={[styles.choiceBtn, active ? styles.choiceBtnActive : '']
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => setTheme(opt.id)}
                        >
                          {t(opt.labelKey)}
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className={styles.section} aria-labelledby="settings-lang-heading">
                  <h3 id="settings-lang-heading" className={styles.sectionTitle}>
                    {t('settings.general.langTitle')}
                  </h3>
                  <p className={styles.sectionDesc}>{t('settings.general.langDesc')}</p>
                  <div className={styles.choiceRow} role="group" aria-label={t('header.languageToggle')}>
                    <button
                      type="button"
                      aria-pressed={locale === 'en'}
                      className={[styles.choiceBtn, locale === 'en' ? styles.choiceBtnActive : '']
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setLocale('en')}
                    >
                      <img src="/flags/gb.svg" alt="" width={16} height={12} className={styles.flagImg} aria-hidden="true" />
                      <span>English (EN)</span>
                    </button>
                    <button
                      type="button"
                      aria-pressed={locale === 'nb'}
                      className={[styles.choiceBtn, locale === 'nb' ? styles.choiceBtnActive : '']
                        .filter(Boolean)
                        .join(' ')}
                      onClick={() => setLocale('nb')}
                    >
                      <img src="/flags/no.svg" alt="" width={16} height={12} className={styles.flagImg} aria-hidden="true" />
                      <span>Norsk bokmål (NB)</span>
                    </button>
                  </div>
                </section>

                <section className={styles.section} aria-labelledby="settings-mode-heading">
                  <h3 id="settings-mode-heading" className={styles.sectionTitle}>
                    {t('settings.general.modeTitle')}
                  </h3>
                  <p className={styles.sectionDesc}>{t('settings.general.modeDesc')}</p>
                  <div className={styles.modeGrid} role="group" aria-label={t('header.experienceMode')}>
                    {MODE_OPTIONS.map((m) => {
                      const active = mode === m;
                      return (
                        <button
                          key={m}
                          type="button"
                          aria-pressed={active}
                          className={[styles.modeCard, active ? styles.modeCardActive : '']
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => setMode(m)}
                        >
                          <span className={styles.modeCardTitle}>{t(`mode.${m}`)}</span>
                          <span className={styles.modeCardDesc}>{t(`mode.${m}Desc`)}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>

                <section className={styles.section} aria-label={t('settings.general.wideTitle')}>
                  <label className={styles.toggleCard}>
                    <span className={styles.toggleText}>
                      <span className={styles.toggleTitle}>{t('settings.general.wideTitle')}</span>
                      <span className={styles.toggleDesc}>{t('settings.general.wideDesc')}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={wide}
                      onChange={(e) => setWide(e.target.checked)}
                      className={styles.toggleCheckbox}
                    />
                  </label>
                </section>
              </div>
            )}

            {activeTab === 'math' && (
              <div
                id="settings-panel-math"
                role="tabpanel"
                aria-labelledby="settings-tab-math"
                className={styles.panelStack}
              >
                <section className={styles.section} aria-labelledby="settings-math-size-heading">
                  <div className={styles.sectionHeader}>
                    <h3 id="settings-math-size-heading" className={styles.sectionTitle}>
                      {t('settings.mathSize.title')}
                    </h3>
                    <span className={styles.currentValue} data-testid="settings-math-scale-value">
                      {mathScale}%
                    </span>
                  </div>
                  <p className={styles.sectionDesc}>{t('settings.mathSize.desc')}</p>

                  <div className={styles.presetRow} role="group" aria-label={t('settings.mathSize.presetsAria')}>
                    {MATH_SCALE_PRESETS.map((preset) => {
                      const active = mathScale === preset;
                      return (
                        <button
                          key={preset}
                          type="button"
                          aria-pressed={active}
                          className={[styles.presetBtn, active ? styles.presetBtnActive : '']
                            .filter(Boolean)
                            .join(' ')}
                          onClick={() => setMathScale(preset)}
                        >
                          <span>{preset}%</span>
                          {preset === DEFAULT_MATH_SCALE && (
                            <span className={styles.presetDefaultTag}>{t('settings.mathSize.defaultTag')}</span>
                          )}
                        </button>
                      );
                    })}
                  </div>

                  <div className={styles.customRow}>
                    <input
                      type="range"
                      min={MIN_MATH_SCALE}
                      max={250}
                      step={5}
                      value={sliderValue}
                      onChange={(e) => setMathScale(Number(e.target.value))}
                      aria-label={t('settings.mathSize.sliderAria')}
                      className={styles.slider}
                    />
                    <div className={styles.customInputWrap}>
                      <label htmlFor="settings-math-custom-input" className={styles.customLabel}>
                        {t('settings.mathSize.customLabel')}
                      </label>
                      <span className={styles.numberBox}>
                        <input
                          id="settings-math-custom-input"
                          type="number"
                          inputMode="numeric"
                          min={MIN_MATH_SCALE}
                          max={MAX_MATH_SCALE}
                          step={5}
                          value={customDraft}
                          onChange={(e) => handleCustomChange(e.target.value)}
                          onBlur={() => commitCustomInput(customDraft)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              e.preventDefault();
                              commitCustomInput(customDraft);
                            }
                          }}
                          className={styles.numberInput}
                        />
                        <span className={styles.percentSuffix} aria-hidden="true">
                          %
                        </span>
                      </span>
                    </div>
                  </div>
                  <p className={styles.rangeHint}>
                    {t('settings.mathSize.rangeHint', { min: MIN_MATH_SCALE, max: MAX_MATH_SCALE })}
                  </p>
                </section>

                <section className={styles.section} aria-label={t('settings.fractions.title')}>
                  <label className={styles.toggleCard}>
                    <span className={styles.toggleText}>
                      <span className={styles.toggleTitle}>{t('settings.fractions.title')}</span>
                      <span className={styles.toggleDesc}>{t('settings.fractions.desc')}</span>
                    </span>
                    <input
                      type="checkbox"
                      checked={fullSizeFractions}
                      onChange={(e) => setFullSizeFractions(e.target.checked)}
                      className={styles.toggleCheckbox}
                    />
                  </label>
                </section>

                <section className={styles.previewCard} aria-label={t('settings.preview.label')}>
                  <span className={styles.previewLabel}>{t('settings.preview.label')}</span>
                  <p className={styles.previewInline}>
                    {t('settings.preview.inlineLead')}{' '}
                    <KatexSpan text={PREVIEW_INLINE_TEX} />
                  </p>
                  <div className={styles.previewDisplay}>
                    <KatexSpan text={PREVIEW_DISPLAY_TEX} displayMode />
                  </div>
                </section>
              </div>
            )}

            {activeTab === 'data' && (
              <div
                id="settings-panel-data"
                role="tabpanel"
                aria-labelledby="settings-tab-data"
                className={styles.panelStack}
              >
                <p className={styles.sectionDesc}>{t('settings.data.desc')}</p>

                <div className={styles.dataSummaryBar}>
                  <span className={styles.dataSummaryText}>
                    {storageOverview.totalKeys === 1
                      ? t('settings.data.summarySingle', {
                          size: formatByteSize(storageOverview.totalBytes),
                        })
                      : t('settings.data.summary', {
                          keys: storageOverview.totalKeys,
                          size: formatByteSize(storageOverview.totalBytes),
                        })}
                  </span>
                  <div className={styles.dataActions}>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      onClick={handleExportBackup}
                      disabled={storageOverview.totalKeys === 0}
                    >
                      {t('settings.data.exportBtn')}
                    </button>
                    <button
                      type="button"
                      className={styles.actionBtn}
                      onClick={() => fileInputRef.current?.click()}
                    >
                      {t('settings.data.importBtn')}
                    </button>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept=".json,application/json"
                      className={styles.hiddenInput}
                      onChange={handleImportFile}
                    />
                  </div>
                </div>

                {dataMessage && (
                  <p
                    role="status"
                    aria-live="polite"
                    className={dataMessage.kind === 'error' ? styles.statusError : styles.statusInfo}
                  >
                    {dataMessage.text}
                  </p>
                )}

                {storageOverview.groups.length === 0 && dbs.length === 0 ? (
                  <p className={styles.emptyData}>{t('settings.data.empty')}</p>
                ) : (
                  <ul className={styles.storageList}>
                    {storageOverview.groups.map((group) => {
                      const groupLabel = t(group.labelKey);
                      return (
                        <li key={group.groupId} className={styles.storageRow} data-testid="settings-data-group" data-group={group.groupId} data-keys={group.keys.join(' ')}>
                          <div className={styles.storageMeta}>
                            <span className={styles.storageName}>{groupLabel}</span>
                            <span className={styles.storageDetails}>
                              {group.keys.length === 1
                                ? t('settings.data.keysCountSingle')
                                : t('settings.data.keysCount', { count: group.keys.length })}{' '}
                              · {formatByteSize(group.bytes)}
                            </span>
                          </div>
                          <button
                            type="button"
                            className={styles.clearGroupBtn}
                            onClick={() => handleClearGroup(groupLabel, group.keys)}
                          >
                            {t('settings.data.clearGroup')}
                          </button>
                        </li>
                      );
                    })}
                    {dbs.map((db) => {
                      const groupLabel = t(db.labelKey);
                      return (
                        <li key={`idb-${db.name}`} className={styles.storageRow} data-testid="settings-data-db" data-db={db.name} data-bytes={db.bytes}>
                          <div className={styles.storageMeta}>
                            <span className={styles.storageName}>{groupLabel}</span>
                            <span className={styles.storageDetails}>
                              {t('settings.data.dbDetails', { count: db.records, size: formatByteSize(db.bytes) })}
                            </span>
                          </div>
                          <button type="button" className={styles.clearGroupBtn} onClick={() => handleClearDb(groupLabel, db.name)} data-testid="settings-data-db-clear">
                            {t('settings.data.clearGroup')}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}

                <StorageExtras t={t} version={storageOverview.totalKeys * 1e9 + storageOverview.totalBytes} onChanged={refreshStorage} />

                {(storageOverview.totalKeys > 0 || dbs.length > 0) && (
                  <div className={styles.dangerBar}>
                    {confirmClearAll ? (
                      <div className={styles.confirmRow}>
                        <button type="button" className={styles.dangerBtn} onClick={handleClearAll}>
                          {t('settings.data.confirmClearAll')}
                        </button>
                        <button
                          type="button"
                          className={styles.actionBtn}
                          onClick={() => setConfirmClearAll(false)}
                        >
                          {t('settings.data.cancel')}
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        className={styles.dangerOutlineBtn}
                        onClick={() => setConfirmClearAll(true)}
                      >
                        {t('settings.data.clearAllBtn')}
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>

          <footer className={styles.footer}>
            {activeTab === 'math' ? (
              <button
                type="button"
                className={styles.resetBtn}
                disabled={isDefault}
                onClick={resetMathSettings}
              >
                {t('settings.reset')}
              </button>
            ) : (
              <span />
            )}
            <button type="button" className={styles.doneBtn} onClick={onClose}>
              {t('common.close')}
            </button>
          </footer>
        </div>
      )}
    </dialog>
  );
}
