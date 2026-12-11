// P6c-2 (D54): the words of the dialog "Figure for publication…" (lib/ui/i18n/inlFig.ts and inlFigNb.ts), English and
// Norwegian together, registered by the part `figExport` (components/Inl/FigureExport.tsx imports this file), as the
// theory's: the first load carries no loader for them. The setup's own fields are the plotter's (plotterExport.ts).
import { registerI18nModules } from '../i18nCore';
import { en } from '../i18n/inlFig';
import { nb } from '../i18n/inlFigNb';

registerI18nModules([{ en, nb }]);
