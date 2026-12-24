// K32 of the backlog sweep (docs/inl-dnl/notes-K32.md) on the real page, run by the areas it touches (`--area k32`: all):
// memory (`own`): ui-k32-session.mjs; adc, settings (`offer`): ui-k32-adc.mjs.
// Saves k32-*.png, at most 1 000 px wide.
import { own } from './ui-k32-session.mjs';
import { offer } from './ui-k32-adc.mjs';

const PARTS = [
  [['memory'], own],
  [['adc', 'settings'], offer],
];

export async function k32Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K32 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K32 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
