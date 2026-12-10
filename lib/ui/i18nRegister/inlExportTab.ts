// E5a (D80): the words of the Export tab (lib/ui/i18n/inlExportTab.ts and inlExportTabNb.ts), English and Norwegian
// together, registered by the part `exportTab` (components/Inl/export/ExportView.tsx imports this file), as the figure
// dialog's: the first load carries no loader for them.
import { registerI18nModules } from '../i18nCore';
import { en } from '../i18n/inlExportTab';
import { nb } from '../i18n/inlExportTabNb';

registerI18nModules([{ en, nb }]);
