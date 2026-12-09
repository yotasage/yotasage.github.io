/**
 * The serial monitor's parts that the first paint does not need (S5d1, B-JS ≤ 120 kB, D234), loaded on first use with
 * `next/dynamic` as the plotter's (components/Plotter/lazy.tsx): the port Inspector (shown once a port or an example is
 * open), the logger editor, the tile settings, the terminal's menu, a macro's editor, Colours ▾ and Marks ▾, and the
 * review of an opened session file. Their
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
import type LoggerEditorComponent from './LoggerEditor';
import type MacroEditorComponent from './MacroEditor';
import type PortInspectorComponent from './PortInspector';
import type * as ReadingPopsModule from './ReadingPops';
import type SessionReviewComponent from './SessionReview';
import type TermMenuComponent from './TermMenu';
import type TileInspectorComponent from './TileInspector';

type Part = 'editor' | 'tile' | 'port';

function Loading({ part }: { part: Part }) {
  const { t } = useI18n();
  const [shown, setShown] = useState(false);
  useEffect(() => {
    const id = window.setTimeout(() => setShown(true), 150);
    return () => window.clearTimeout(id);
  }, []);
  return (
    <div className={ph.lazy} role="status" data-testid="serial-lazy-loading" data-part={part}>
      {shown && (
        <>
          <span className={ph.lazySpin} aria-hidden="true" />
          {t(`serialPhone.loading.${part}`)}
        </>
      )}
    </div>
  );
}

const loadEditor = () =>
  // @ts-expect-error TS2835, see above.
  import('./LoggerEditor') as Promise<{ default: typeof LoggerEditorComponent }>;
const loadTile = () =>
  // @ts-expect-error TS2835, see above.
  import('./TileInspector') as Promise<{ default: typeof TileInspectorComponent }>;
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

export const LoggerEditor = dynamic(loadEditor, { ssr: false, loading: () => <Loading part="editor" /> }) as typeof LoggerEditorComponent;
export const TileInspector = dynamic(loadTile, { ssr: false, loading: () => <Loading part="tile" /> }) as typeof TileInspectorComponent;
export const PortInspector = dynamic(loadPort, { ssr: false, loading: () => <Loading part="port" /> }) as typeof PortInspectorComponent;
/** The review of an opened session file: mounted only while one is under review (its dialog opens on mount). */
export const SessionReview = dynamic(loadReview, { ssr: false }) as typeof SessionReviewComponent;
/** The terminal's menu (right-click, a long press, the menu key): mounted only while open; it places and focuses
 * itself on mount. */
export const TermMenu = dynamic(loadMenu, { ssr: false }) as typeof TermMenuComponent;
/** A macro's editor and the toolbar's Colours ▾ and Marks ▾: each mounted with its Popover only while open, so the
 * Popover's focus and placing run once the content is there. */
export const MacroEditor = dynamic(loadMacro, { ssr: false }) as typeof MacroEditorComponent;
export const ColoursPop = dynamic(() => loadPops().then((m) => m.ColoursPop), { ssr: false }) as typeof ReadingPopsModule.ColoursPop;
export const MarksPop = dynamic(() => loadPops().then((m) => m.MarksPop), { ssr: false }) as typeof ReadingPopsModule.MarksPop;

/** Fetches the parts' chunks once the page is idle after its first paint (each at most once). */
export function usePreloadParts(): void {
  useEffect(() => {
    const go = () => {
      for (const load of [loadPort, loadMenu, loadPops, loadMacro, loadEditor, loadTile, loadReview]) void load().catch(() => undefined);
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
