/**
 * P6c-1 (D56, B-JS): the part `exportMenu` (lazyPart.tsx), the Export menu's items (ExportItems.tsx with their words,
 * lib/ui/i18n/inlExportMenu.ts), loaded when the menu first opens and with the other parts on idle. The menu's button,
 * its message and the session file input stay in the first load (ExportMenu.tsx). P6c-2: also the charts' export
 * buttons' items (`FigureItems`) and each figure's "Figure for publication…".
 */
import { part } from './lazyPart';
import type * as ExportItemsModule from './ExportItems';

// @ts-expect-error TS2835: Turbopack resolves our own files without the extension (CLAUDE.md, "tsconfig uses module node16").
export const EXPORT_MENU = part('exportMenu', () => import('./ExportItems') as Promise<typeof ExportItemsModule>);
