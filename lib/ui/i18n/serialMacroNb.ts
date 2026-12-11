// The Norwegian of serialMacro.ts (S6e, D332): loaded only when Norwegian is chosen (D236), by the registration of the
// macro editor's part (components/Serial/MacroEditor.tsx, lib/ui/i18nRegister/serialMacro.ts).
import type { en } from './serialMacro';

export const nb: Record<keyof typeof en, string> = {
  'serialSend.done': 'Ferdig',

  'serialSend.macro.name': 'Navn',
  'serialSend.macro.text': 'Tekst',
  'serialSend.macro.escapes': 'Escape-koder',
  'serialSend.macro.key': 'Tast',
  'serialSend.macro.noKey': 'Ingen',
  'serialSend.macro.keyNote.help': '{key} åpner nettleserens hjelp utenfor denne siden; her sender den makroen.',
  'serialSend.macro.keyNote.find': '{key} er nettleserens Finn neste; her sender den makroen.',
  'serialSend.macro.keyNote.reload': '{key} laster siden på nytt i de fleste nettlesere; her sender den makroen.',
  'serialSend.macro.keyNote.caret': '{key} slår på markørnavigering i noen nettlesere; her sender den makroen.',
  'serialSend.macro.keyNote.fullscreen': '{key} gir fullskjerm i de fleste nettlesere, og nettleseren kan fange den først.',
  'serialSend.macro.keyNote.devtools': '{key} åpner utviklerverktøyene i de fleste nettlesere, og nettleseren fanger den først.',
  'serialSend.macro.repeat': 'Gjenta hvert',
  'serialSend.macro.ms': 'ms',
  'serialSend.macro.times': 'ganger (0: til den stoppes)',
  'serialSend.macro.onConnect': 'Send ved tilkobling',
  'serialSend.macro.onConnectNote': 'Sendes etter hver tilkobling og gjenoppkobling av denne porten, fra neste gang den åpnes.',
  'serialSend.macro.onConnectDevice': 'Sendes etter hver tilkobling av en ekte port; de simulerte eksemplene starter av seg selv.',
  'serialSend.macro.remove': 'Fjern',

  'serialSend.macro.kind': 'makro',
  'serialSend.macro.close': 'Lukk makroen',
  'serialSend.undo.macroName': 'Makronavn «{name}»',
  'serialSend.undo.macroText': 'Makro {name}: tekst',
  'serialSend.undo.macroEscapes': 'Makro {name}: escape-koder',
  'serialSend.undo.macroEnd': 'Makro {name}: linjeslutt',
  'serialSend.undo.macroKey': 'Makro {name}: tast',
  'serialSend.undo.macroKeyTook': '{key} til {name} (tatt fra {from})',
  'serialSend.undo.macroRepeat': 'Makro {name}: gjentakelse',
  'serialSend.undo.macroConnect': 'Makro {name}: send ved tilkobling',
  'serialSend.undo.macroRemove': 'Makro {name} fjernet',
};
