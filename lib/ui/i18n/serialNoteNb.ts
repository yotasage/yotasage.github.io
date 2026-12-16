// The Norwegian of serialNote.ts, loaded only when Norwegian is chosen (S5d4, D236; lib/ui/i18nRegister/serial.ts).
import type { en } from './serialNote';

export const nb: Record<keyof typeof en, string> = {
  'serialNote.aria': 'Om verktøyet',
  'serialNote.lead': 'Nytt.',
  'serialNote.now':
    'Leser og logger serieporter med Web Serial (Edge, Chrome, Firefox 151+), med sju simulerte enheter så du kan prøve uten en enhet. Verdier finnes med fangster laget av enkle trinn, til fliser, store målere og logger.',
  'serialNote.more': 'Hva som er kontrollert',
  'serialNote.less': 'Mindre',
  'serialNote.checked':
    'Kontrollert med automatiske tester i Edge: en etterlignet serieport spiller de simulerte enhetene gjennom hele siden, hver lagret logg sammenlignes byte for byte med linjene som kom inn, hver grense for fart og minne er målt, fangster laget av trinn kontrolleres mot de samme trinnene gjort ett og ett, og målervisningen, eksemplenes portnavn og sletting av flere logger på en gang har egne kontroller. To timer med rask tekst og fire loggere og en time i et minimert vindu mistet ingen linje. Et ekte kort har ikke vært gjennom disse testene ennå, så før en logg som betyr noe, er en kort prøvekjøring lurt.',
  'serialNote.limits':
    'Ikke ennå: en logger som kjører over en åpnet lagret logg (forhåndsvisningen virker allerede der). Fangstbyggeren finnes to steder, fanen Fangst og visningen Fangster, for å se hva som virker best. Senere: fortløpende plott av verdiene og heksvisning.',
};
