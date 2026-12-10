// FFT U1c-2b: the plot's part of the toolbar row, compact enough for one row from 1280 px: the views as segmented
// tabs, the plotter's PlSelect for unit, scale, X axis and style, the spectrum's overlays behind "Show ▾", the Time
// tab's "Windowed" and the Window tab's Shape | Response and "Compare with" inline. Which home each control finally gets
// is U4's.
import type { FocusEvent, KeyboardEvent } from 'react';
import type { PlotTabId, PlotThemeId, ResolvedWindowKind, SpectrumScale, YAxisUnit } from '../../lib/fft/types';
import { WINDOW_CATALOGUE } from '../../lib/dsp/windows';
import { useI18n } from '../../lib/ui/i18n';
import PlSelect, { type PlOption } from '../Plotter/PlSelect';
import ToolbarMenu from './ToolbarMenu';
import { into } from './portal';
import { keyAttrs, useKeyActions, useMac, type KeyAction } from './useFftKeys';
import type { RunKeyId } from '../../lib/fft/keys';
import type { WindowViewId } from './plotStageTypes';
import r from '../../styles/FftPanels.module.css';

export interface PlotToolbarProps {
  plotTab: PlotTabId;
  onTab: (tab: PlotTabId) => void;
  /** U5a: on a phone the views are a menu in the top bar's place (named by the view shown); elsewhere tabs here. */
  viewsHost?: HTMLElement | null;
  isCzt: boolean;
  yUnit: YAxisUnit;
  scale: SpectrumScale;
  xScale: 'linear' | 'log';
  plotTheme: PlotThemeId;
  showMarkers: boolean;
  showIdealFloor: boolean;
  showNoiseFloor: boolean;
  windowView: WindowViewId;
  windowCompare: ResolvedWindowKind | null;
  windowed: boolean;
  windowAtF0: boolean;
  onChangeYUnit: (u: YAxisUnit) => void;
  onChangeScale: (s: SpectrumScale) => void;
  onChangeXScale: (s: 'linear' | 'log') => void;
  onChangePlotTheme: (th: PlotThemeId) => void;
  onToggleMarkers: () => void;
  onToggleIdealFloor: () => void;
  onToggleNoiseFloor: () => void;
  /** U8c-2: Show ▾ "Reset label places" while a callout is moved (slots.tsx). */
  labelsMoved?: boolean;
  onResetLabels?: () => void;
  onWindowView: (v: WindowViewId) => void;
  onChangeWindowCompare: (k: ResolvedWindowKind | null) => void;
  onToggleWindowed: () => void;
  onToggleWindowAtF0: () => void;
}

export const Y_UNITS: readonly PlOption<YAxisUnit>[] = [
  ['dBFS', 'dBFS'],
  ['dBV', 'dBV'],
  ['dBm', 'dBm'],
  ['nsd', 'NSD (dBFS/Hz)'],
  ['asd', 'ASD (dB/√Hz)'],
];

export default function PlotToolbar(p: PlotToolbarProps) {
  const { t } = useI18n();
  const tabs: { id: PlotTabId; label: string }[] = [
    { id: 'spectrum', label: t('fft.plot.tabSpectrum') },
    { id: 'time', label: t('fft.plot.tabTime') },
    { id: 'harmonics', label: t('fft.plot.tabHarmonics') },
    { id: 'window', label: t('fft.plot.tabWindow') },
    { id: 'intnoise', label: t('fft.plot.tabIntNoise') },
  ];
  // X2b-1b: 1–5 pick the views (the key table's `tab.*` rows, run by ./useFftKeys); nothing when the view shows already.
  const mac = useMac();
  const acts: Partial<Record<RunKeyId, KeyAction>> = {};
  for (const tb of tabs) acts[`tab.${tb.id}`] = () => (p.plotTab === tb.id ? false : p.onTab(tb.id));
  useKeyActions(acts);
  const check = (on: boolean, flip: () => void, label: string, testId: string, title?: string) => (
    <label className={r.toggle} title={title}>
      <input type="checkbox" checked={on} onChange={flip} data-testid={testId} />
      {label}
    </label>
  );

  // U6b-1 (P38): WAI-ARIA tabs with manual activation (a view change is an undo entry, and Window opens the dock):
  // the arrow keys (Up and Down in the phone's column), Home and End move the focus among the tabs, Enter or Space
  // chooses; only the chosen tab is a Tab stop. The plot is their panel (PlotStage `fft-plot-panel`, not on a phone).
  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const list = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]')];
    const i = list.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    const n = list.length;
    const k = e.key;
    const j = k === 'ArrowRight' || k === 'ArrowDown' ? (i + 1) % n : k === 'ArrowLeft' || k === 'ArrowUp' ? (i - 1 + n) % n : k === 'Home' ? 0 : k === 'End' ? n - 1 : -1;
    if (j < 0) return;
    e.preventDefault();
    e.stopPropagation();
    list.forEach((b, x) => (b.tabIndex = x === j ? 0 : -1));
    list[j].focus();
  };
  // Leaving the tabs without choosing makes the chosen tab the Tab stop again.
  const onBlur = (e: FocusEvent<HTMLDivElement>) => {
    if (e.currentTarget.contains(e.relatedTarget as Node | null)) return;
    e.currentTarget.querySelectorAll<HTMLButtonElement>('[role=tab]').forEach((b) => (b.tabIndex = b.getAttribute('aria-selected') === 'true' ? 0 : -1));
  };
  const views = (
    <div className={`${r.seg} ${p.viewsHost ? r.segColumn : ''}`} role="tablist" aria-label={t('fft.toolbar.tabs')} aria-orientation={p.viewsHost ? 'vertical' : 'horizontal'} onKeyDown={onKeyDown} onBlur={onBlur}>
      {tabs.map((tb) => {
        const k = keyAttrs(`tab.${tb.id}`, mac);
        return (
        <button
          key={tb.id}
          id={`fft-plot-tab-${tb.id}`}
          title={`${tb.label} (${k.hint})`}
          aria-keyshortcuts={k.aria}
          type="button"
          role="tab"
          aria-selected={p.plotTab === tb.id}
          aria-controls={p.viewsHost ? undefined : 'fft-plot-panel'}
          tabIndex={p.plotTab === tb.id ? 0 : -1}
          className={r.segItem}
          data-testid={`fft-plot-tab-${tb.id}`}
          onClick={() => p.onTab(tb.id)}
        >
          {tb.label}
        </button>
        );
      })}
    </div>
  );

  return (
    <div className={r.bar}>
      {p.viewsHost
        ? into(p.viewsHost, (
          <ToolbarMenu label={tabs.find((tb) => tb.id === p.plotTab)?.label ?? t('fft.toolbar.tabs')} title={t('fft.toolbar.tabs')} testId="fft-view-menu" closeOnPick>
            {views}
          </ToolbarMenu>
        ))
        : views}

      {p.plotTab === 'spectrum' && (
        <>
          <PlSelect<YAxisUnit> className={r.compact} value={p.yUnit} options={Y_UNITS} onChange={p.onChangeYUnit} ariaLabel={t('fft.plot.yUnit')} testId="fft-y-unit" />
          {p.yUnit !== 'asd' && p.yUnit !== 'nsd' && (
            <span title={t('fft.plot.scaleTitle')} className={r.group}>
              <PlSelect<SpectrumScale>
                className={r.compact}
                value={p.scale}
                options={[['tone', t('fft.plot.scaleTone')], ['noise', t('fft.plot.scaleNoise')]]}
                onChange={p.onChangeScale}
                ariaLabel={t('fft.plot.scale')}
                testId="fft-scale"
              />
            </span>
          )}
          <PlSelect<'linear' | 'log'>
            className={r.compact}
            value={p.xScale}
            options={[['linear', t('fft.plot.lin')], ['log', t('fft.plot.log')]]}
            onChange={p.onChangeXScale}
            ariaLabel={t('fft.plot.xScale')}
            testId="fft-x-scale"
          />
        </>
      )}

      <PlSelect<PlotThemeId>
        className={r.compact}
        value={p.plotTheme}
        options={[['auto', t('fft.plot.themeAuto')], ['mpl-default', t('fft.plot.themeDefault')], ['mpl-grid', t('fft.plot.themeGrid')], ['mpl-dark', t('fft.plot.themeDark')]]}
        onChange={p.onChangePlotTheme}
        ariaLabel={t('fft.plot.theme')}
        testId="fft-plot-theme"
      />

      {p.plotTab === 'spectrum' && (
        <ToolbarMenu label={t('fft.toolbar.show')} title={t('fft.toolbar.showTip')} testId="fft-show-menu" closeOnPick>
          <span className={r.menuItem}>{check(p.showMarkers, p.onToggleMarkers, t('fft.plot.markers'), 'fft-markers')}</span>
          <span className={r.menuItem}>{check(p.showIdealFloor, p.onToggleIdealFloor, t('fft.plot.idealFloor'), 'fft-ideal-floor')}</span>
          <span className={r.menuItem}>{check(p.showNoiseFloor, p.onToggleNoiseFloor, t('fft.plot.noiseFloor'), 'fft-noise-floor')}</span>
          {!p.isCzt && <span className={r.menuItem}>{check(p.windowAtF0, p.onToggleWindowAtF0, t('fft.plot.winAtF0'), 'fft-win-at-f0', t('fft.plot.winAtF0Tip'))}</span>}
          {p.labelsMoved && (
            <button type="button" className={r.menuItem} data-testid="fft-labels-reset" onClick={p.onResetLabels}>
              {t('fft.undo.labelsReset')}
            </button>
          )}
        </ToolbarMenu>
      )}

      {p.plotTab === 'time' && check(p.windowed, p.onToggleWindowed, t('fft.plot.windowed'), 'fft-windowed', t('fft.plot.windowedTip'))}

      {p.plotTab === 'window' && (
        <>
          <div className={r.seg} role="group" aria-label={t('fft.plot.winViewLabel')}>
            {(['shape', 'response'] as const).map((v) => (
              <button
                key={v}
                type="button"
                aria-pressed={p.windowView === v}
                className={r.segItem}
                title={t(v === 'shape' ? 'fft.plot.winShapeTip' : 'fft.plot.winResponseTip')}
                data-testid={`fft-win-${v}`}
                onClick={() => p.onWindowView(v)}
              >
                {t(v === 'shape' ? 'fft.plot.winShape' : 'fft.plot.winResponse')}
              </button>
            ))}
          </div>
          <span className={r.group}>
            {t('fft.plot.compareWith')}
            <PlSelect<string>
              className={r.compact}
              value={p.windowCompare ?? ''}
              options={[['', t('fft.plot.compareNone')], ...WINDOW_CATALOGUE.map((w) => [w.id, t(`fft.wname.${w.id}`)] as const)]}
              onChange={(v) => p.onChangeWindowCompare((v || null) as ResolvedWindowKind | null)}
              ariaLabel={t('fft.plot.compareWith')}
              testId="fft-win-compare"
            />
          </span>
        </>
      )}
    </div>
  );
}
