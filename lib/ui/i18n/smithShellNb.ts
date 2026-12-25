// The Norwegian words of smithShell.ts (loaded only when Norwegian is chosen, BL732).
import type { en } from './smithShell';

export const nb: Record<keyof typeof en, string> = {
  'smith.pageTitle': 'Smith-diagram · yotasage',
  'smith.title': 'Smith-diagram',
  'smith.workbench': 'Arbeidsbenk',
  'smith.learn': 'Lær og oppgaver',
  'smith.theory': 'Teori og referanser',
  'smith.inspectorTabsAria': 'Inspektørverktøy',
  'smith.tab.circuit': 'Krets',
  'smith.tab.solver': 'Løser',
  'smith.tab.sweep': 'Sveip',
  'smith.tab.equations': 'Ligninger',
  'smith.tab.export': 'Eksport',
  'smith.theoryTabsAria': 'Teori- og referanseseksjoner',
  'smith.theoryTab.theory': 'Teori',
  'smith.theoryTab.references': 'Referanser',
  'smith.referencesLead':
    'Kildene til teorien på denne siden, i rekkefølgen de først siteres.',
  'smith.quick.badge': 'Rask modus',
  'smith.quick.bannerText':
    'Viser Krets og Eksport. Bytt til Standard for automatisk løser, frekvenssveip og sanntidsligninger.',
  'smith.quick.switchStandard': 'Bytt til Standard',
  'smith.quick.switchTeaching': 'Prøv Læringsmodus',
  'smith.teaching.gridTitle': 'Lese Z- og Y-sirkler',
  'smith.teaching.gridBody':
    'Sirkler med konstant resistans (r) tangerer åpen-krets-punktet til høyre (Γ = +1), mens konstant konduktans (g) speiler dem til venstre (Γ = −1). Bytt mellom Z-, Y- og ZY-rutenett for å lese impedans og admittans samtidig.',
  'smith.teaching.circuitTitle': 'Tilpasning med serie- og parallellbuer',
  'smith.teaching.circuitBody':
    'En seriereaktans følger en konstant r-sirkel (spole med klokken, kondensator mot klokken). En parallellsusceptans følger en konstant g-sirkel. Dra et håndtak på diagrammet for å styre en node inn på r = 1 eller g = 1.',
  'smith.teaching.solverTitle': 'Konstruksjonssirkler i løseren',
  'smith.teaching.solverBody':
    'Marker én eller to komponenter som ukjente og velg et mål (for eksempel VSWR = 1). Løseren skjærer sirkelen fra lasten med sirkelen fra målet — og gir to, én eller ingen eksakte løsninger.',
  'smith.teaching.sweepTitle': 'Frekvenssveip, båndbredde og Q',
  'smith.teaching.sweepBody':
    'Diskrete komponenter tilpasser ved f₀ og sprer seg til et frekvensspor over båndet. Høyere Q = |x|/r gir smalere VSWR-båndbredde; legg til markører for å måle refleksjonstap og impedans ved båndkantene.',
  'smith.teaching.equationsTitle': 'Levende ligninger og kryssmarkering',
  'smith.teaching.equationsBody':
    'Hold over eller fokuser på en variabel for å utheve buen, noden eller avlesningen på diagrammet. Klikk på en utledningslenke for å se hele utregningen.',
};
