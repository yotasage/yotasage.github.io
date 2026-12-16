// X2b-2 (ux.md §8, docs/fft/notes-X2b-2.md): the FFT tool's commands in the site's palette (Ctrl+K), built each time
// the palette opens or its query changes (lib/ui/commandPalette.tsx `usePageCommands`, called in FftTool). Loaded when
// the page is idle (./lazy.tsx `preloadFftCommands`), never on the first load. First every row of the key table the
// palette lists (lib/fft/keySheet.ts `paletteRows`: the key rows but Space, Ctrl+K, Ctrl+V and Esc) with its keys,
// each running the very action its key runs (./useFftKeys.ts `runKey`, the router's registry), so nothing is written
// twice; the rows the key would leave alone now are not listed (every row while the Theory shows, the plot's under the
// meter view). Then the page's own commands that call a handler it has: Start screen, the examples, the Theory or the
// Analyzer, Copy settings link, Customize headline…, and on the Spectrum the Y-axis unit, its scale and the X-axis.
// X2c and X2d add theirs at the end of `fftCommandGroup` (the settings link's, the automatic choices' Keep and Auto).
// X2d-1: last, for each automatic choice (lib/fft/autoChoices.ts) "Keep …: value", and for each choice the visitor
// owns "… back to Auto" (lib/fft/autoText.ts `backChoices`), each one undo entry dispatched through `dispatch`.
// It imports no module of the page's own (components/Fft): what it runs comes in `FftCommandPage`, so its chunk does not
// split the page's first load (B-JS).
import '../../lib/ui/i18nRegister/fftKeys';
import '../../lib/ui/i18nRegister/fftAuto';
import { autoAction, autoChoices, keepAction } from '../../lib/fft/autoChoices';
import { autoText, backChoices } from '../../lib/fft/autoText';
import { selectActiveDataset, type DocAction } from '../../lib/fft/state/store';
import { keyLabel, paletteRows } from '../../lib/fft/keySheet';
import { keyHint, type RunKeyId } from '../../lib/fft/keys';
import { BUILTIN_PRESETS, type BuiltinPresetId } from '../../lib/fft/data/presets';
import type { AnalysisResult, YAxisUnit } from '../../lib/fft/types';
import type { PlotChoices } from '../../lib/fft/state/doc';
import type { FftStore } from '../../lib/fft/state/store';
import type { TFunc } from '../../lib/ui/i18n';
import type { PageCommand, PageCommandGroup } from '../../lib/ui/commandPalette';
import type { TranslationKey } from '../../lib/ui/translations';
import type { Workspace } from './theoryTab';

/** What the builder reads of the page when the palette opens. */
export interface FftCommandPage {
  t: TFunc;
  mac: boolean;
  store: FftStore;
  /** The Theory tab shows (the analyzer's keys are off). */
  away: boolean;
  /** A result is shown (the plot, the strip and the settings link are there). */
  result: boolean;
  onStart: () => void;
  onExample: (id: BuiltinPresetId) => void;
  onTab: (ws: Workspace) => void;
  onCopyLink: () => void;
  /** The router's action for a row (./useFftKeys.ts `runKey`). */
  run: (id: RunKeyId) => void;
  /** The Y-axis units with their names (./PlotToolbar.tsx `Y_UNITS`). */
  yUnits: readonly (readonly [YAxisUnit, string])[];
  /** X2d-1: the analysis shown (the automatic window's pick comes from it) and the store's dispatch for Keep and Auto. */
  shown: AnalysisResult | null;
  dispatch: (a: DocAction) => void;
}

export function fftCommandGroup(c: FftCommandPage): PageCommandGroup {
  const { t } = c;
  const doc = c.store.getState().history.present;
  const items: PageCommand[] = [];
  const add = (id: string, title: string, run: () => void, keys?: string, keywords?: string) => items.push({ id, title, run, keys, keywords });
  if (!c.away) {
    for (const r of paletteRows()) {
      if (r.at && doc.strip.meter) continue;
      const id = r.id as RunKeyId;
      add(id, t(keyLabel(id) as TranslationKey), () => c.run(id), keyHint(id, c.mac), 'key shortcut');
    }
  }
  add('start', t('fft.keys.cmd.start'), c.onStart, undefined, 'open file example recent');
  for (const e of BUILTIN_PRESETS) {
    add(`example-${e.id}`, t('fft.keys.cmd.example', { name: t(`fft.preset.${e.id}` as TranslationKey) }), () => c.onExample(e.id), undefined, 'example demo preset');
  }
  add('workspace', t(c.away ? 'fft.keys.cmd.analyzer' : 'fft.keys.cmd.theory'), () => c.onTab(c.away ? 'analyzer' : 'theory'), undefined, 'theory analyzer tab');
  if (!c.result || c.away) return { label: t('fft.title'), items };
  add('copy-link', t('fft.keys.cmd.copyLink'), c.onCopyLink, undefined, 'share url');
  // The strip's own Customize… button (its panel is anchored there), while the strip is shown and not collapsed.
  const custom = document.querySelector<HTMLElement>('[data-testid=fft-strip-customize]');
  if (custom) add('customize', t('fft.keys.cmd.customize'), () => custom.click(), undefined, 'headline strip figures tiles');
  const p = doc.plot;
  if (p.tab === 'spectrum') {
    const set = (patch: Partial<PlotChoices>) => () => c.store.dispatch({ type: 'plot', patch });
    const choice = (what: string, name: string) => t('fft.keys.cmd.choice', { what, name });
    for (const [u, name] of c.yUnits) if (u !== p.yUnit) add(`y-${u}`, choice(t('fft.plot.yUnit'), name), set({ yUnit: u }), undefined, 'unit');
    if (p.yUnit !== 'asd' && p.yUnit !== 'nsd') {
      const other = p.scale === 'tone' ? 'noise' : 'tone';
      add(`scale-${other}`, choice(t('fft.plot.scale'), t(other === 'tone' ? 'fft.plot.scaleTone' : 'fft.plot.scaleNoise')), set({ scale: other }), undefined, 'y scale');
    }
    const x = p.xScale === 'log' ? 'linear' : 'log';
    add(`x-${x}`, choice(t('fft.plot.xScale'), t(x === 'log' ? 'fft.plot.log' : 'fft.plot.lin')), set({ xScale: x }), undefined, 'x axis scale');
  }
  // X2d-1: the automatic choices' Keep, then Back to Auto for what the visitor owns.
  for (const ch of autoChoices(doc, selectActiveDataset(c.store.getState()), c.shown)) {
    const keep = keepAction(ch);
    if (keep) add(`auto-keep-${ch.id}`, t('fft.auto.cmd.keep', { keep: t(`fft.auto.keep.${ch.id}`), value: autoText(ch.value, t) }), () => c.dispatch(keep), undefined, 'auto automatic keep own');
  }
  for (const ch of backChoices(doc)) {
    const back = autoAction(ch);
    if (back) add(`auto-back-${ch.id}`, t(`fft.auto.back.${ch.id}`), () => c.dispatch(back), undefined, 'auto automatic default reset');
  }
  return { label: t('fft.title'), items };
}
