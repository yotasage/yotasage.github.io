// FFT U1c-2c (P48): the settings link and the saved setups, out of FftTool. E1e (P4): they are in the Setup panel's
// head (./setup/SetupPanel.tsx `SetupHead`), which reads them with `useSetupActions` (published here while the page's
// one useSavedSetups is mounted); the palette's Copy link calls FftTool's as before.
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import type { Setup } from '../../lib/fft/types';
import { deleteUserPreset, loadSavedPresets, saveUserPreset, type SavedUserPreset } from '../../lib/fft/state/settings';
import type { PlotChoices } from '../../lib/fft/state/doc';
import type { FftStore } from '../../lib/fft/state/store';
import type * as LinkEncodeModule from '../../lib/fft/state/linkEncode';
import type { ReadFix } from '../../lib/fft/data/open';
import type { TFunc } from '../../lib/ui/i18n';
import { whenIdle } from './lazy';

// U8d-2a: the link's encoder is off the first load (lib/fft/state/linkEncode.ts), fetched when the page is idle, so
// "Copy settings link" normally has it at once (the clipboard is written in the click's own turn).
let linkEncode: typeof LinkEncodeModule | null = null;
const loadEncode = () =>
  // @ts-expect-error TS2835: no extension in import() (CLAUDE.md; components/Viewer3D/Viewer3D.tsx).
  (import('../../lib/fft/state/linkEncode') as Promise<typeof LinkEncodeModule>).then((m) => (linkEncode = m));

/** What the Setup panel's head shows and does (E1e). */
export interface SetupActions {
  savedPresets: SavedUserPreset[];
  onCopySettingsLink: () => Promise<{ ok: boolean; dropped: string[] }>;
  onSaveUserPreset: (name: string) => void;
  onLoadUserPreset: (preset: SavedUserPreset) => void;
  onDeleteUserPreset: (id: string) => void;
}

let published: SetupActions | null = null;
const listeners = new Set<() => void>();
function publish(a: SetupActions | null): void {
  published = a;
  for (const l of listeners) l();
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
};
const none = () => null;

/** The page's settings link and saved setups for the Setup panel's head (null until the page has mounted them). */
export function useSetupActions(): SetupActions | null {
  return useSyncExternalStore(subscribe, () => published, none);
}

/** The saved setups (`localStorage` `fft:presets`, read after mount), the note on a loaded one (E38) and the actions. */
export function useSavedSetups(store: FftStore, t: TFunc, fixOf: (id: string) => Promise<ReadFix | undefined>) {
  const [savedPresets, setSavedPresets] = useState<SavedUserPreset[]>([]);
  const [presetNote, setPresetNote] = useState<string | null>(null);
  const dismissPresetNote = useCallback(() => setPresetNote(null), []);
  useEffect(() => setSavedPresets(loadSavedPresets()), []);
  useEffect(() => whenIdle(() => void loadEncode().catch(() => {})), []);

  // P27: the link carries everything but the samples (lib/fft/state/link.ts); P51: copied only, the address is left alone.
  const onCopySettingsLink = useCallback(async () => {
    try {
      const s = store.getState();
      const { encodeLink } = linkEncode ?? (await loadEncode());
      // X2c-1: the active file's read options (raw samples, delimiter, decimal comma), so the file reads the same there.
      const id = s.history.present.datasets.activeId;
      const fix = id ? await fixOf(id) : undefined;
      const { hash, dropped } = encodeLink(s.history.present, s.view, fix);
      const url = `${window.location.origin}${window.location.pathname}${hash}`;
      if (navigator.clipboard && navigator.clipboard.writeText) await navigator.clipboard.writeText(url);
      return { ok: true, dropped };
    } catch {
      return { ok: false, dropped: [] };
    }
  }, [store, fixOf]);

  const onSaveUserPreset = useCallback((name: string) => {
    const { setup, plot } = store.getState().history.present;
    setSavedPresets(saveUserPreset(name, { v: 1, setup, yUnit: plot.yUnit, scale: plot.scale, xScale: plot.xScale, plotTheme: plot.theme }));
  }, [store]);

  // A saved setup chosen explicitly restores everything it holds (D18), checked on loading (E38): one undo entry.
  const onLoadUserPreset = useCallback((preset: SavedUserPreset) => {
    const doc = store.getState().history.present;
    const st = preset.settings;
    const plot: PlotChoices = { ...doc.plot };
    if (st.yUnit) plot.yUnit = st.yUnit;
    if (st.scale) plot.scale = st.scale;
    if (st.xScale) plot.xScale = st.xScale;
    if (st.plotTheme) plot.theme = st.plotTheme;
    const owned = [...new Set([...doc.owned, ...(Object.keys(st.setup) as (keyof Setup)[])])];
    store.dispatch({ type: 'apply', doc: { setup: { ...doc.setup, ...st.setup }, owned, followed: {}, plot }, label: { key: 'fft.undo.preset', params: { name: preset.name } } });
    setPresetNote(
      preset.dropped && preset.dropped.length > 0
        ? t('fft.preset.dropped', { name: preset.name, fields: preset.dropped.join(', ') })
        : null,
    );
  }, [store, t]);

  const onDeleteUserPreset = useCallback((id: string) => {
    setSavedPresets(deleteUserPreset(id));
  }, []);

  const actions = useMemo<SetupActions>(
    () => ({ savedPresets, onCopySettingsLink, onSaveUserPreset, onLoadUserPreset, onDeleteUserPreset }),
    [savedPresets, onCopySettingsLink, onSaveUserPreset, onLoadUserPreset, onDeleteUserPreset],
  );
  useEffect(() => publish(actions), [actions]);
  useEffect(() => () => publish(null), []);

  return { savedPresets, presetNote, dismissPresetNote, onCopySettingsLink, onSaveUserPreset, onLoadUserPreset, onDeleteUserPreset };
}
