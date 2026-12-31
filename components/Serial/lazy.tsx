/**
 * The serial monitor's parts that the first paint does not need (S5d1, B-JS ≤ 120 kB, D234), loaded on first use with
 * `next/dynamic` as the plotter's (components/Plotter/lazy.tsx): the port Inspector (shown once a port or an example is
 * open), the logger editor, the tile settings, the capture builder (V3a), the terminal's menu, a macro's editor and the colour rules (Inspector
 * parts since S6d2), Marks ▾, the key map, the review of an opened session file, the Guide tab's view (U1a),
 * the find and filter bars and the macro row (U1b), the Logs tab's view, the saved logs' browser (U3a, BL606), and the
 * values strip's meter view (W4). Their
 * chunks are also fetched once the page is idle after its first paint (`usePreloadParts`), so a visitor seldom waits;
 * when an Inspector part is still on its way, a "Loading the …" note shows in its place after 150 ms (shorter waits
 * show nothing).
 *
 * With "module": "node16", TypeScript takes the site's files for CommonJS and wants a file extension in `import()`
 * (which Turbopack does not resolve), hence the `@ts-expect-error` on each (CLAUDE.md). Next.js wants each `dynamic`
 * call's options as an object literal, so they are written out every time.
 */

import dynamic from 'next/dynamic';
import { useEffect, useState } from 'react';
import { useI18n } from '../../lib/ui/i18n';
import ph from '../../styles/SerialPhone.module.css';
import type CaptureBuilderComponent from './SerialCaptureBuilder';
import type * as FindBarModule from './FindBar';
import type KeyMapComponent from './KeyMap';
import type LoggerEditorComponent from './SerialLoggerEditor';
import type MacroEditorComponent from './MacroEditor';
import type MacroRowComponent from './MacroRow';
import type PortInspectorComponent from './PortInspector';
import type * as ReadingPopsModule from './ReadingPops';
import type RulesInspectorComponent from './RulesInspector';
import type SessionReviewComponent from './SessionReview';
import type SerialViewComponent from './SerialViews';
import type LogsViewComponent from './LogsView';
import type CapturesViewComponent from './CapturesView';
import type TermMenuComponent from './TermMenu';
import type TileInspectorComponent from './TileInspector';
import type CaptureRowsComponent from './CaptureRows';
import type TileMeterComponent from './TileMeter';

type Part = 'editor' | 'tile' | 'capture' | 'port' | 'rules' | 'macro' | 'keys' | 'view';
const FLOAT = { position: 'fixed', top: 44, right: 12, zIndex: 120, height: 'auto', borderRadius: 6, boxShadow: 'var(--pl-shadow-dialog)' } as const;
/** U1a: a tab's view lies over the Monitor, and so does its wait, so the Monitor never changes size. */
const OVER = { position: 'absolute', inset: 0, zIndex: 5, height: 'auto', alignItems: 'flex-start' } as const;

function Loading({ part }: { part: Part }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 150);
    return () => window.clearTimeout(id);
  }, []);
  // the key map has no slot of its own while it loads: its wait floats under the title bar
  if (part === 'keys' && !shown) return null;
  return (
    <div className={ph.lazy} style={part === 'keys' ? FLOAT : part === 'view' ? OVER : undefined} role="status" data-testid="serial-lazy-loading" data-part={part}>
      {shown && (
        <>
          <span className={ph.lazySpin} aria-hidden="true" />
          {part === 'keys' ? t('serial.shell.keysLoading') : t(`serialPhone.loading.${part}`)}
        </>
      )}
    </div>
  );
}

const loadEditor = () =>
  // @ts-expect-error TS2835, see above.
  import('./SerialLoggerEditor') as Promise<{ default: typeof LoggerEditorComponent }>;
const loadTile = () =>
  // @ts-expect-error TS2835, see above.
  import('./TileInspector') as Promise<{ default: typeof TileInspectorComponent }>;
const loadCapture = () =>
  // @ts-expect-error TS2835, see above.
  import('./SerialCaptureBuilder') as Promise<{ default: typeof CaptureBuilderComponent }>;
const loadPort = () =>
  // @ts-expect-error TS2835, see above.
  import('./PortInspector') as Promise<{ default: typeof PortInspectorComponent }>;

const loadReview = () =>
  // @ts-expect-error TS2835, see above.
  import('./SessionReview') as Promise<{ default: typeof SessionReviewComponent }>;
const loadMenu = () =>
  // @ts-expect-error TS2835, see above.
  import('./TermMenu') as Promise<{ default: typeof TermMenuComponent }>;
const loadMacro = () =>
  // @ts-expect-error TS2835, see above.
  import('./MacroEditor') as Promise<{ default: typeof MacroEditorComponent }>;
const loadPops = () =>
  // @ts-expect-error TS2835, see above.
  import('./ReadingPops') as Promise<typeof ReadingPopsModule>;
const loadRules = () =>
  // @ts-expect-error TS2835, see above.
  import('./RulesInspector') as Promise<{ default: typeof RulesInspectorComponent }>;
const loadView = () =>
  // @ts-expect-error TS2835, see above.
  import('./SerialViews') as Promise<{ default: typeof SerialViewComponent }>;
const loadLogs = () =>
  // @ts-expect-error TS2835, see above.
  import('./LogsView') as Promise<{ default: typeof LogsViewComponent }>;
const loadCapView = () =>
  // @ts-expect-error TS2835, see above.
  import('./CapturesView') as Promise<{ default: typeof CapturesViewComponent }>;
const loadMacroRow = () =>
  // @ts-expect-error TS2835, see above.
  import('./MacroRow') as Promise<{ default: typeof MacroRowComponent }>;
const loadFind = () =>
  // @ts-expect-error TS2835, see above.
  import('./FindBar') as Promise<typeof FindBarModule>;
const loadKeys = () =>
  // @ts-expect-error TS2835, see above.
  import('./KeyMap') as Promise<{ default: typeof KeyMapComponent }>;
const loadCapRows = () =>
  // @ts-expect-error TS2835, see above.
  import('./CaptureRows') as Promise<{ default: typeof CaptureRowsComponent }>;
const loadMeter = () =>
  // @ts-expect-error TS2835, see above.
  import('./TileMeter') as Promise<{ default: typeof TileMeterComponent }>;

export const LoggerEditor = dynamic(loadEditor, { ssr: false, loading: () => <Loading part="editor" /> }) as typeof LoggerEditorComponent;
export const TileInspector = dynamic(loadTile, { ssr: false, loading: () => <Loading part="tile" /> }) as typeof TileInspectorComponent;
/** V3a (D584): Inspector › Capture, the capture builder, with its wait in the Inspector's place as the other parts. */
export const CaptureBuilder = dynamic(loadCapture, { ssr: false, loading: () => <Loading part="capture" /> }) as typeof CaptureBuilderComponent;
export const PortInspector = dynamic(loadPort, { ssr: false, loading: () => <Loading part="port" /> }) as typeof PortInspectorComponent;
/** The review of an opened session file: mounted only while one is under review (its dialog opens on mount). */
export const SessionReview = dynamic(loadReview, { ssr: false }) as typeof SessionReviewComponent;
/** The terminal's menu (right-click, a long press, the menu key): mounted only while open; it places and focuses
 * itself on mount. */
export const TermMenu = dynamic(loadMenu, { ssr: false }) as typeof TermMenuComponent;
/** S6d2 (D323): Inspector › Macro and Inspector › Colour rules, the Inspector's parts for a macro and the colour rules,
 * with their wait in the Inspector's place as the other parts. */
export const MacroEditor = dynamic(loadMacro, { ssr: false, loading: () => <Loading part="macro" /> }) as typeof MacroEditorComponent;
export const RulesInspector = dynamic(loadRules, { ssr: false, loading: () => <Loading part="rules" /> }) as typeof RulesInspectorComponent;
/** Marks ▾: mounted with its Popover only while open, so the Popover's focus and placing run once the content is there. */
/** S6d2: the key map (`?`, the title bar's Keys): mounted only while open; it takes the focus on mount. */
export const KeyMap = dynamic(loadKeys, { ssr: false, loading: () => <Loading part="keys" /> }) as typeof KeyMapComponent;
/** U1a (D355): the Guide tab's view, with its wait over the Monitor as the view itself. */
export const SerialViewPanel = dynamic(loadView, { ssr: false, loading: () => <Loading part="view" /> }) as typeof SerialViewComponent;
/** U3a (BL606): the Logs tab's view (the saved logs' browser and the selected log), with its wait over the Monitor. */
export const LogsView = dynamic(loadLogs, { ssr: false, loading: () => <Loading part="view" /> }) as typeof LogsViewComponent;
/** V3b (R31): the Captures tab's view (the capture list and the builder wide), with its wait over the Monitor. */
export const CapturesView = dynamic(loadCapView, { ssr: false, loading: () => <Loading part="view" /> }) as typeof CapturesViewComponent;
export const MarksPop = dynamic(() => loadPops().then((m) => m.MarksPop), { ssr: false }) as typeof ReadingPopsModule.MarksPop;
/** U1b (D388): the find bar and the filter bar, mounted only while shown (the find bar takes the focus on mount). */
export const FindBar = dynamic(() => loadFind().then((m) => m.FindBar), { ssr: false }) as typeof FindBarModule.FindBar;
/** U1b (D388): the macro row, shown only with a source; its F-key sends start once it is there. */
export const MacroRow = dynamic(loadMacroRow, { ssr: false }) as typeof MacroRowComponent;
/** V2b (D570): the Captures section's rows, below its header on the first load; fetched with the idle parts. */
export const CaptureRows = dynamic(loadCapRows, { ssr: false }) as typeof CaptureRowsComponent;
/** W4 (R41, D688): the values strip's meter view, with its wait over the stage as the views'. */
export const TileMeter = dynamic(loadMeter, { ssr: false, loading: () => <Loading part="view" /> }) as typeof TileMeterComponent;
export const FilterBar = dynamic(() => loadFind().then((m) => m.FilterBar), { ssr: false }) as typeof FindBarModule.FilterBar;

/** Fetches the parts' chunks once the page is idle after its first paint (each at most once). */
export function usePreloadParts(): void {
  useEffect(() => {
    const go = () => {
      for (const load of [loadPort, loadMenu, loadPops, loadMacro, loadRules, loadEditor, loadTile, loadCapture, loadReview, loadKeys, loadView, loadLogs, loadCapView, loadFind, loadMacroRow, loadCapRows, loadMeter]) void load().catch(() => undefined);
    };
    const w = window as Window & { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => number; cancelIdleCallback?: (id: number) => void };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(go, { timeout: 4000 });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(go, 1500);
    return () => window.clearTimeout(id);
  }, []);
}
