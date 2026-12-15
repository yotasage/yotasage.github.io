import React from 'react';
import { type BenchSettings, clearView, countSet, inherited, isSet, type Look, LOOKS, type PageView, resolve, setView, TOOL } from '../../lib/bench/view/settings';
import type { TFunc } from '../../lib/ui/i18n';
import styles from '../../styles/BenchLooks.module.css';

type Update = (change: (s: BenchSettings) => BenchSettings) => void;

export const lookWord = (look: Look, t: TFunc): string => t(`bench.look.${look}`);
const asLook = (v: string): Look | undefined => (v === 'standard' || v === 'screen' || v === 'panel' ? v : undefined);

/**
 * The tool's look as three buttons side by side (the quick switch of the Instruments bar): one press and every
 * card that has no look of its own changes. Cards that do have one (their own, or their model's) are counted, with
 * one button that makes them take the tool's again.
 */
export function LookSwitch({ settings, update, t }: { settings: BenchSettings; update: Update; t: TFunc }) {
  const own = countSet(settings, 'look');
  return (
    <span className={styles.switchWrap}>
      <span className={styles.switch} role="group" aria-label={t('bench.look.label')} data-act="look-tool">
        <span className={styles.switchLabel} aria-hidden="true">{t('bench.look.label')}</span>
        {LOOKS.map((look) => (
          <button key={look} type="button" data-look={look} aria-pressed={settings.tool.look === look} onClick={() => update((s) => setView(s, TOOL, 'look', look))}>
            {lookWord(look, t)}
          </button>
        ))}
      </span>
      {own > 0 && (
        <button type="button" className={styles.switchReset} data-act="look-clear" onClick={() => update((s) => clearView(s, 'look'))}>
          {t('bench.look.clear', { n: own })}
        </button>
      )}
    </span>
  );
}

/** The look at one level under the tool's (a model, an instrument): one of the three, or as the level above. */
export function LookSelect({ settings, update, scope, chain, className, levelName, t }: {
  settings: BenchSettings;
  update: Update;
  scope: string;
  /** The scopes this one inherits through, itself first. */
  chain: readonly string[];
  className: string;
  levelName: (from: string) => string;
  t: TFunc;
}) {
  const own = isSet(settings, 'look', scope);
  const above = inherited(settings, 'look', chain, scope);
  return (
    <select className={className} value={own ? resolve(settings, 'look', [scope]).value : ''} onChange={(e) => { const v = asLook(e.target.value); update((s) => setView(s, scope, 'look', v)); }}>
      <option value="">{t('bench.view.as', { level: levelName(above.from), value: lookWord(above.value, t) })}</option>
      {LOOKS.map((look) => <option key={look} value={look}>{lookWord(look, t)}</option>)}
    </select>
  );
}

const PAGE_VIEWS: readonly PageView[] = ['cards', 'bench'];

/** The page's view (step U4): the grid of cards, or the bench of whole front panels. Two buttons side by side, so
 * the way back to the cards is always where the way in was. */
export function ViewSwitch({ view, onChange, t }: { view: PageView; onChange: (view: PageView) => void; t: TFunc }) {
  return (
    <span className={styles.switch} role="group" aria-label={t('bench.deck.view.label')} data-act="page-view">
      <span className={styles.switchLabel} aria-hidden="true">{t('bench.deck.view.label')}</span>
      {PAGE_VIEWS.map((v) => (
        <button key={v} type="button" data-view={v} aria-pressed={view === v} onClick={() => onChange(v)}>
          {t(`bench.deck.view.${v}`)}
        </button>
      ))}
    </span>
  );
}
