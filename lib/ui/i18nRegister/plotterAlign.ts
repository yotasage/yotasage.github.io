// The plotter's words for comparing captures (N4b), English and Norwegian together: imported by the lazy parts that
// show them (AlignDialog.tsx, AlignNote.tsx, CanvasContextMenu.tsx, the Inspector's trace parts, FormulaChips.tsx) and
// asked for by useAlign.ts right after the first render, so they stay out of the first load (P5c).
import { registerI18nModules } from '../i18nCore';
import * as plotterAlign from '../i18n/plotterAlign';

registerI18nModules([plotterAlign]);
