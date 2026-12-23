export const en = {
  // Shared navigation & common UI actions
  'common.tools': 'Tools',
  'common.skipToContent': 'Skip to content',
  'common.close': 'Close',
  'common.copy': 'Copy',
  'common.copied': 'Copied',
  'common.undo': 'Undo',
  'common.redo': 'Redo',
  'common.clear': 'Clear',
  'common.back': 'Back',

  // Header controls & accessibility labels
  'header.homeAria': 'Back to all tools',
  'header.workspaceNav': 'Workspace views',
  'header.experienceMode': 'Experience mode',
  'header.themeSelector': 'Color theme',
  'header.languageToggle': 'Switch language',
  'header.switchToNb': 'Bytt til norsk bokmål (NB)',
  'header.switchToEn': 'Switch to English (EN)',
  'header.wideView': 'Wide view',
  'header.wideViewEnable': 'Expand to wide view (full window width)',
  'header.wideViewDisable': 'Return to standard width',
  'header.settings': 'Settings',
  'header.settingsAria': 'Open site settings',
  'header.share': 'Share / QR code',
  'header.shareAria': 'Share this page or show QR code',
  'header.commandPalette': 'Quick jump',
  'header.commandPaletteAria': 'Open quick tool switcher (Ctrl+K)',

  // Custom 404 page
  'notFound.pageTitle': 'Page not found · yotasage',
  'notFound.eyebrow': '404 · Page not found',
  'notFound.title': 'We couldn’t find that page',
  'notFound.lead': 'The address {path} doesn’t match a tool route. Tool URLs usually end with /main.',
  'notFound.leadGeneric': 'This address doesn’t match a route on yotasage.github.io.',
  'notFound.didYouMean': 'Did you mean to open this tool?',
  'notFound.missingMainHint': 'Tool routes end with /main',
  'notFound.openSuggested': 'Open {tool}',
  'notFound.otherMatches': 'Matching tools',
  'notFound.searchPlaceholder': 'Search all 27 tools and 33 PDF utilities…',
  'notFound.searchAria': 'Search for a tool',
  'notFound.backHome': 'Browse all tools',

  // Theme labels
  'theme.light': 'Light',
  'theme.dark': 'Dark',
  'theme.hc': 'High contrast',
  'theme.hcShort': 'HC',
  'theme.system': 'System',

  // Experience mode labels
  'mode.quick': 'Quick',
  'mode.standard': 'Standard',
  'mode.teaching': 'Teaching',
  'mode.quickDesc': 'Essential controls and core outputs only',
  'mode.standardDesc': 'Full engineering workbench',
  'mode.teachingDesc': 'Inline tips, formulas, and theory links',

  // Teaching callout
  'teaching.badge': 'Teaching note',
  'teaching.readTheory': 'Read theory →',

  // Footer
  'footer.share': 'Share',
  'footer.shareAria': 'Share this page or show QR code',
  'footer.citeTool': 'Cite this tool',
  'footer.citePage': 'Cite this page',
  'footer.updated': 'Updated {date}',
  'footer.commitTitle': 'Latest git commit for this page ({hash})',
  'footer.hashTitle': 'SHA-256 content hash ({hash}) — click to cite',
  'footer.references': 'References',
  'footer.licenses': 'Licenses',
  'footer.github': 'GitHub',
  'footer.reportIssue': 'Report an issue',
  'footer.localOnly': '100% client-side — your files never leave your device',

  // Shared equation derivation dialog
  'derive.titlePrefix': 'Derivation: {title}',
  'derive.close': 'Close',
  'derive.closeAria': 'Close the derivation',
  'derive.stepOf': 'Step {current} of {total}',
  'derive.withNumbers': 'With your numbers',
  'derive.back': 'Back',
  'derive.nextStep': 'Next step',
  'derive.showAll': 'Show all',
} as const;

export const nb: Record<keyof typeof en, string> = {
  // Shared navigation & common UI actions
  'common.tools': 'Verktøy',
  'common.skipToContent': 'Hopp til innhold',
  'common.close': 'Lukk',
  'common.copy': 'Kopier',
  'common.copied': 'Kopiert',
  'common.undo': 'Angre',
  'common.redo': 'Gjør om',
  'common.clear': 'Tøm',
  'common.back': 'Tilbake',

  // Header controls & accessibility labels
  'header.homeAria': 'Tilbake til alle verktøy',
  'header.workspaceNav': 'Arbeidsområder',
  'header.experienceMode': 'Visningsmodus',
  'header.themeSelector': 'Fargetema',
  'header.languageToggle': 'Bytt språk',
  'header.switchToNb': 'Bytt til norsk bokmål (NB)',
  'header.switchToEn': 'Switch to English (EN)',
  'header.wideView': 'Bred visning',
  'header.wideViewEnable': 'Utvid til bred visning (full vindusbredde)',
  'header.wideViewDisable': 'Tilbake til standard bredde',
  'header.settings': 'Innstillinger',
  'header.settingsAria': 'Åpne innstillinger for nettstedet',
  'header.share': 'Del / QR-kode',
  'header.shareAria': 'Del denne siden eller vis QR-kode',
  'header.commandPalette': 'Hurtighopp',
  'header.commandPaletteAria': 'Åpne hurtigvelger for verktøy (Ctrl+K)',

  // Custom 404 page
  'notFound.pageTitle': 'Siden ble ikke funnet · yotasage',
  'notFound.eyebrow': '404 · Siden ble ikke funnet',
  'notFound.title': 'Vi fant ikke denne siden',
  'notFound.lead': 'Adressen {path} samsvarer ikke med noen verktøyrute. Verktøyadresser slutter vanligvis med /main.',
  'notFound.leadGeneric': 'Denne adressen samsvarer ikke med noen side på yotasage.github.io.',
  'notFound.didYouMean': 'Mente du å åpne dette verktøyet?',
  'notFound.missingMainHint': 'Verktøyruter slutter med /main',
  'notFound.openSuggested': 'Åpne {tool}',
  'notFound.otherMatches': 'Lignende verktøy',
  'notFound.searchPlaceholder': 'Søk blant alle 27 verktøy og 33 PDF-funksjoner…',
  'notFound.searchAria': 'Søk etter et verktøy',
  'notFound.backHome': 'Se alle verktøy',

  // Theme labels
  'theme.light': 'Lys',
  'theme.dark': 'Mørk',
  'theme.hc': 'Høy kontrast',
  'theme.hcShort': 'HK',
  'theme.system': 'System',

  // Experience mode labels
  'mode.quick': 'Rask',
  'mode.standard': 'Standard',
  'mode.teaching': 'Læring',
  'mode.quickDesc': 'Kun de viktigste feltene og resultatene',
  'mode.standardDesc': 'Fullverdig ingeniørverktøy',
  'mode.teachingDesc': 'Forklaringer, formler og lenker til teori',

  // Teaching callout
  'teaching.badge': 'Læringsnotat',
  'teaching.readTheory': 'Les teori →',

  // Footer
  'footer.share': 'Del',
  'footer.shareAria': 'Del denne siden eller vis QR-kode',
  'footer.citeTool': 'Siter dette verktøyet',
  'footer.citePage': 'Siter denne siden',
  'footer.updated': 'Oppdatert {date}',
  'footer.commitTitle': 'Siste git-commit for denne siden ({hash})',
  'footer.hashTitle': 'SHA-256-innholdshash ({hash}) — klikk for å sitere',
  'footer.references': 'Referanser',
  'footer.licenses': 'Lisenser',
  'footer.github': 'GitHub',
  'footer.reportIssue': 'Rapporter et problem',
  'footer.localOnly': '100 % lokalt i nettleseren — filene dine forlater aldri enheten',

  // Shared equation derivation dialog
  'derive.titlePrefix': 'Utledning: {title}',
  'derive.close': 'Lukk',
  'derive.closeAria': 'Lukk utledningen',
  'derive.stepOf': 'Trinn {current} av {total}',
  'derive.withNumbers': 'Med dine tall',
  'derive.back': 'Tilbake',
  'derive.nextStep': 'Neste trinn',
  'derive.showAll': 'Vis alle',
};
