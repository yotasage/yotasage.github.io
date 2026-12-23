// K30 of the backlog sweep (docs/inl-dnl/notes-K30.md), on the page:
// - drift (`drift`, BL716): a log of two runs one way under a drift that bends says in the Inspector's Drift model
//   section that these runs cannot tell the drift from INL, with a size in volts, in both languages; the same drift with
//   runs both ways, and two runs without a drift, say nothing of it. The page's words are read against the made drift.
// Saves k30-*.png, at most 1 000 px wide.
import { choose, idle, selectLog, textOf, until } from './ui-k24b.mjs';
import { openSection } from './ui-insp.mjs';

const T0 = Date.UTC(2026, 11, 1, 8);
const iso = (t) => new Date(t).toISOString().replace('Z', '');
export const asFile = (name, lines) => ({ name, b64: Buffer.from(lines.join('\n') + '\n').toString('base64'), lastModified: 1_700_000_000_000 });
/** Gaussian noise from a seed. */
export function noise(seed) {
  let s = seed;
  const r = () => ((s = (s * 1103515245 + 12345) % 2147483648) / 2147483648);
  return () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
}

/** A DAC's log, 32 codes of 20 mV, 40 readings a code, with an offset drift of a·x + b·x² (V), x −1 to 1 over the log. */
function driftLog(codes, a, b, seed) {
  const g = noise(seed);
  const n = codes.length * 40;
  const inl = Array.from({ length: 32 }, () => 4e-4 * g());
  return ['time,DCV (V)', ...Array.from({ length: n }, (_, i) => {
    const c = codes[Math.floor(i / 40)];
    const x = (2 * i) / (n - 1) - 1;
    return `${iso(T0 + 1000 * i)},${(0.1 + 0.02 * c + inl[c] + a * x + b * x * x + 3e-6 * g()).toFixed(8)}`;
  })];
}
const down = Array.from({ length: 32 }, (_, i) => 31 - i);
const up = [...down].reverse();
const ONE_WAY = [...down, ...down];
const BOTH_WAYS = [...up, ...down.slice(1), ...up.slice(1), ...down.slice(1)];

async function drift(h, browser, base) {
  const { ok, openPage, dropFiles, OUT, join } = h;
  const o = await openPage(browser, base, { viewport: { width: 1440, height: 1100 } });
  const { page } = o;
  await dropFiles(page, [asFile('Oneway.csv', driftLog(ONE_WAY, 5e-4, 3e-4, 7)), asFile('Bothways.csv', driftLog(BOTH_WAYS, 5e-4, 3e-4, 8)), asFile('Still.csv', driftLog(ONE_WAY, 0, 0, 9))]);
  await page.waitForFunction(() => document.querySelectorAll('[data-testid=inl-log]').length === 3, null, { timeout: 60000 });
  await idle(page);
  await selectLog(page, 'Oneway');
  await openSection(page, 'linearity');
  await choose(page, 'combine', 'drift');
  await openSection(page, 'drift');
  const facts = () => until(page, () => textOf(page, 'inl-drift-facts'), (v) => v.length > 0, 30000);
  await facts();
  const note = await until(page, () => textOf(page, 'inl-drift-alias'), (v) => v.length > 0);
  const size = /about ([\d.]+) (µV|mV)/.exec(note ?? '');
  const volts = size ? size[1] * (size[2] === 'mV' ? 1e-3 : 1e-6) : NaN;
  ok(/cannot tell a drift that bends from INL/.test(note ?? '') && volts > 5e-6 && volts < 1e-3, 'BL716: two runs one way under a drift that bends: the Drift model section says the runs cannot tell it from INL, with a size', note);
  await page.locator('[data-testid=inl-insp-drift]').screenshot({ path: join(OUT, 'k30-drift-note.png') });
  await page.click('[data-testid=inl-lang]');
  const nb = await until(page, () => textOf(page, 'inl-drift-alias'), (v) => /drift som bøyer seg/.test(v));
  ok(!!nb && !/\binl\.[a-z]+\./.test(nb), 'BL716: the same in Norwegian', nb);
  await page.click('[data-testid=inl-lang]');
  for (const [name, what] of [['Bothways', 'the same drift with runs both ways'], ['Still', 'two runs one way without a drift']]) {
    await selectLog(page, name);
    await idle(page);
    await openSection(page, 'drift');
    const f = await facts();
    await page.waitForTimeout(300);
    ok(!!f && (await page.locator('[data-testid=inl-drift-alias]').count()) === 0, `BL716: ${what} says nothing of it`, f?.slice(0, 200));
  }
  ok(o.rec.errors.length === 0, 'K30 drift: no page error', o.rec.errors.join(' | '));
  await o.context.close();
}

const PARTS = [[['drift'], drift]];

export async function k30Areas(browser, base, flags, h, want, alone) {
  for (const [areas, part] of PARTS) {
    if (!alone && !areas.some((a) => want(a))) continue;
    console.log(`\n--- K30 ${part.name} (areas ${areas.join(', ')})`);
    try {
      await part(h, browser, base, flags);
    } catch (e) {
      h.ok(false, `K30 ${part.name}: ran to its end`, String(e.stack ?? e.message).slice(0, 600));
    }
  }
}
