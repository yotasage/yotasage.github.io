// E5a (D80), E5b: the words of the Export tab (lib/ui/i18n/inlExportTab.ts, inlExportTab2.ts and their Nb), English and Norwegian
// together, registered by the part `exportTab` (components/Inl/export/ExportView.tsx imports this file), as the figure
// dialog's: the first load carries no loader for them.
import { registerI18nModules } from '../i18nCore';
import { en } from '../i18n/inlExportTab';
import { nb } from '../i18n/inlExportTabNb';
import { en as en2 } from '../i18n/inlExportTab2';
import { nb as nb2 } from '../i18n/inlExportTab2Nb';

registerI18nModules([{ en, nb }, { en: en2, nb: nb2 }]);
