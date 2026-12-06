// The tool catalog's words (every tool card's title, category and description, and the PDF tool list's), registered by
// lib/ui/toolCatalog.ts for every page that shows the catalog (home, 404, command palette, settings) (P5b).
import * as home from '../i18n/home';
import * as pdfTools from '../i18n/pdfTools';
import { registerI18nModules } from '../i18nCore';

registerI18nModules([home, pdfTools]);
