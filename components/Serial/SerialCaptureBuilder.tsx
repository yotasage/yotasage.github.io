// The capture builder as the serial monitor shows it (step L10 of docs/log-hub/engine-steps.md): the shared one
// (components/Logging/CaptureBuilder.tsx) with what a serial monitor gives it: the shown port's last lines, Apply with the
// tiles taken along as one undo entry, the tiles and loggers that use a value, the marks in the terminal (D582) and the
// Guide's part on the steps. Loaded with the builder only (lazy.tsx).
import { useCallback, useMemo, type MutableRefObject } from 'react';
import CaptureBuilder, { type CaptureBuilderProps } from '../Logging/CaptureBuilder';
import type { CaptureBuilderHost, CaptureLine } from '../Logging/host';
import { captureValues, newCaptureId } from '../../lib/logging/page/captureList';
import type { SourceMirror } from '../../lib/serial/mirror';
import { applyCapture } from '../../lib/serial/page/captureApply';
import { usedBy } from '../../lib/serial/page/modelParts';
import type { UndoHistory } from '../../lib/serial/page/undo';
import type { Settings, SettingsHub } from '../../lib/serial/settings';
import { loadModel } from './modelLoad';
import type { TerminalView } from './terminalView';

/** The port's lines the sample steps through (the logger editor's preview has as many, D155). */
const LINES = 200;
/** The Guide's part the steps' `?` opens: "A capture's steps" in the chapter Captures, tiles and logs (V6a, D631). */
const GUIDE_ID = 'serial-guide-captures-steps';

function linesOf(m: SourceMirror): CaptureLine[] {
  const out: CaptureLine[] = [];
  for (let n = Math.max(m.first, m.end - LINES); n < m.end; n++) {
    if (!m.has(n)) continue;
    const text = m.text(n);
    if (text !== '') out.push({ n, text });
  }
  return out;
}

/** Brings the Guide's part on the steps into sight, once the Guide is drawn. */
function showSteps(): void {
  let k = 0;
  const go = () => {
    const h = document.getElementById(GUIDE_ID);
    if (!h) {
      if (k++ < 60) requestAnimationFrame(go);
      return;
    }
    const v = h.closest<HTMLElement>('[role=tabpanel]');
    if (v) v.scrollTop += h.getBoundingClientRect().top - v.getBoundingClientRect().top - 12;
    h.focus({ preventScroll: true });
  };
  requestAnimationFrame(go);
}

export default function SerialCaptureBuilder({ hub, settings, history, mirror, viewRef, onGuide, ...rest }: Omit<CaptureBuilderProps, 'host' | 'mark'> & {
  hub: SettingsHub;
  settings: Settings;
  history: UndoHistory;
  /** The shown port's lines, or null (no port shown: a paste field). */
  mirror: SourceMirror | null;
  viewRef: MutableRefObject<TerminalView | null>;
}) {
  const { t } = rest;
  const lines = useMemo(() => (mirror ? () => linesOf(mirror) : null), [mirror]);
  const mark = useCallback<NonNullable<CaptureBuilderProps['mark']>>((marks) => {
    const v = viewRef.current;
    if (!v) return undefined;
    v.setMarker(marks);
    return () => v.setMarker(null);
  }, [viewRef]);
  const host: CaptureBuilderHost = {
    list: settings.captures.list,
    lines,
    apply: async (capture, { isNew, edit }) => {
      const md = await loadModel();
      const now = hub.get();
      const c = isNew && now.captures.list.some((x) => x.id === capture.id) ? { ...capture, id: newCaptureId(now.captures.list) } : capture;
      const r = applyCapture({ captures: now.captures.list, loggers: now.loggers.list, tiles: now.tiles.list }, c);
      if (!('added' in r)) return { problem: r.problem };
      md.commitParts(hub, history, { captures: { list: r.value.captures }, loggers: { list: r.value.loggers }, tiles: { ...now.tiles, list: r.value.tiles } },
        t(`serialCapture.b.undo.${edit ? 'edit' : r.added ? 'add' : 'change'}`, { name: captureValues(c).map((v) => v.name).join(', ') }));
      return { capture: r.value.captures.find((x) => x.id === c.id) ?? c };
    },
    used: (value) => {
      const u = usedBy({ loggers: settings.loggers.list, tiles: settings.tiles.list }, value);
      return {
        tiles: u.tiles.map((id) => ({ id, label: settings.tiles.list.find((x) => x.id === id && x.kind === 'value')?.label ?? id })),
        loggers: u.loggers.map((id) => ({ id, label: settings.loggers.list.find((x) => x.id === id)?.spec.name ?? id })),
      };
    },
  };
  return <CaptureBuilder {...rest} host={host} mark={mark} onGuide={onGuide && (() => { onGuide(); showSteps(); })} />;
}
