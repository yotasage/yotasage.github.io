// The page's activity lights (D119, U1a D352): one 100 ms timer for every light, the port rows' RX and TX, the folded
// Ports header's lights of all ports together and the folded Loggers header's writing light. Each user adds its tick;
// the timer runs only while one is added. Ticks write straight into the DOM, so a busy port never re-renders React.

/** The lights' timer step (ms). */
export const LIGHT_MS = 100;
/** A light stays lit this long after the last byte, so a single line still blinks visibly (D29). */
export const LIT_MS = 160;

const ticks = new Set<() => void>();
let timer = 0;

/** Adds `tick` to the lights' timer and runs it once now; the returned function takes it off again. */
export function onLightTick(tick: () => void): () => void {
  ticks.add(tick);
  if (!timer) timer = window.setInterval(() => {
    for (const f of ticks) f();
  }, LIGHT_MS);
  tick();
  return () => {
    ticks.delete(tick);
    if (ticks.size === 0 && timer) {
      window.clearInterval(timer);
      timer = 0;
    }
  };
}
