// The serial monitor's words for the macro editor (Inspector › Macro), in English. Moved from serialSend.ts in S6e
// (D332) so that the page's first load no longer carries them; the keys keep their names. Registered by the part itself
// (components/Serial/MacroEditor.tsx, loaded on first use or on idle) through lib/ui/i18nRegister/serialMacro.ts; the
// Norwegian is serialMacroNb.ts, loaded only when Norwegian is chosen (D236).
export const en = {
  'serialSend.done': 'Done',

  'serialSend.macro.name': 'Name',
  'serialSend.macro.text': 'Text',
  'serialSend.macro.escapes': 'Escapes',
  'serialSend.macro.key': 'Key',
  'serialSend.macro.noKey': 'None',
  'serialSend.macro.keyNote.help': '{key} opens the browser\'s help outside this page; here it sends the macro.',
  'serialSend.macro.keyNote.find': '{key} is the browser\'s Find next; here it sends the macro.',
  'serialSend.macro.keyNote.reload': '{key} reloads the page in most browsers; here it sends the macro.',
  'serialSend.macro.keyNote.caret': '{key} turns on caret browsing in some browsers; here it sends the macro.',
  'serialSend.macro.keyNote.fullscreen': '{key} is full screen in most browsers, which may take it first.',
  'serialSend.macro.keyNote.devtools': '{key} opens the developer tools in most browsers, which take it first.',
  'serialSend.macro.repeat': 'Repeat every',
  'serialSend.macro.ms': 'ms',
  'serialSend.macro.times': 'times (0: until stopped)',
  'serialSend.macro.onConnect': 'Send on connect',
  'serialSend.macro.onConnectNote': 'Sent after every connect and reconnect of this port, from the next time it opens.',
  'serialSend.macro.onConnectDevice': 'Sent after every connect of a real port; the simulated examples start on their own.',
  'serialSend.macro.remove': 'Remove',

  'serialSend.macro.kind': 'macro',
  'serialSend.macro.close': 'Close the macro',
  'serialSend.undo.macroName': 'Macro name "{name}"',
  'serialSend.undo.macroText': 'Macro {name}: text',
  'serialSend.undo.macroEscapes': 'Macro {name}: escapes',
  'serialSend.undo.macroEnd': 'Macro {name}: line end',
  'serialSend.undo.macroKey': 'Macro {name}: key',
  'serialSend.undo.macroKeyTook': '{key} to {name} (taken from {from})',
  'serialSend.undo.macroRepeat': 'Macro {name}: repeat',
  'serialSend.undo.macroConnect': 'Macro {name}: send on connect',
  'serialSend.undo.macroRemove': 'Macro {name} removed',
};
