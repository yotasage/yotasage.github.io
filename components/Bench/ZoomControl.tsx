import React from 'react';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP } from '../../lib/bench/view/fit';
import { type BenchSettings, setZoom } from '../../lib/bench/view/settings';
import type { TFunc } from '../../lib/ui/i18n';
import bench from '../../styles/Bench.module.css';
import styles from '../../styles/BenchZoom.module.css';
import Popover from './frame/Popover';

interface Props {
  settings: BenchSettings;
  update: (change: (s: BenchSettings) => BenchSettings) => void;
  t: TFunc;
  /** In the Instruments view's bar: a small button that opens the slider (from 760 px of window; under it the cards
   * stand one under the other at the screen's width). Else the slider itself (Settings' Display card). */
  bar?: boolean;
}

/** The zoom's word: Fit, or the percentage. */
export function zoomWord(zoom: number | null, t: TFunc): string {
  return zoom === null ? t('bench.zoom.fit') : t('bench.zoom.pct', { n: zoom });
}

/**
 * BL568, the owner's answers of 2026-12-18: the cards' and the bench view's fronts' zoom, a percentage of the width at
 * which the first row is seen whole (Fit, the default). Moving the slider leaves Fit; Auto brings it back (the site's
 * "no forced modes", as the bench view's density has). A tool-level setting, kept with the page's settings.
 */
export default function ZoomControl({ settings, update, t, bar = false }: Props) {
  const zoom = settings.zoom;
  const fit = zoom === null;
  const word = zoomWord(zoom, t);
  const body = (
    <span className={styles.row} data-testid={bar ? 'zoom-bar' : 'zoom-settings'} data-zoom={fit ? 'fit' : zoom}>
      <input
        type="range"
        className={styles.range}
        min={ZOOM_MIN}
        max={ZOOM_MAX}
        step={ZOOM_STEP}
        value={fit ? 100 : zoom}
        aria-label={t('bench.zoom.aria')}
        aria-valuetext={fit ? t('bench.zoom.fitText') : word}
        data-act="zoom-range"
        onChange={(e) => {
          const v = Number(e.target.value);
          update((s) => setZoom(s, v));
        }}
      />
      <output className={styles.value} aria-hidden="true">{word}</output>
      <button type="button" className={`${bench.btnQuiet} ${styles.auto}`} data-act="zoom-auto" aria-pressed={fit} title={t('bench.zoom.autoHelp')} onClick={() => update((s) => setZoom(s, null))}>
        {t('bench.zoom.auto')}
      </button>
    </span>
  );
  if (!bar) return body;
  return (
    <span className={styles.bar}>
      <Popover kind="text" icon="zoom" label={word} aria={t('bench.zoom.menu', { value: word })} title={t('bench.zoom.menu', { value: word })} act="zoom" align="end" width={320} heading={t('bench.zoom.label')}>
        <p className={styles.note}>{t('bench.zoom.short')}</p>
        {body}
      </Popover>
    </span>
  );
}
