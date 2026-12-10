// The serial monitor's Logs and Guide tabs (U1a, D355): for now each view's one line saying it comes in a later step
// (U3 fills Logs, U4 the Guide). Registered by the views' part (components/Serial/SerialViews.tsx, loaded on first use,
// D332's way), the Norwegian (serialViewsNb.ts) only when Norwegian is chosen (D236). The tabs' names are serial.ts's
// `serial.ws.*`, on the first load with the title bar.
export const en = {
  'serialViews.logsSoon': 'The saved logs get a view of their own here in a later step. Until then they are listed under Loggers on the Monitor tab.',
  'serialViews.guideSoon': 'A guide to the page comes here in a later step. Until then, Keys (?) lists every key, and the note under the title says what works.',
};
