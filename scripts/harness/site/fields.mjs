// The row `fields` of routes.mjs (BL735): every number field a page shows keeps what is typed into it. A field that
// puts a value back while a person types joins that value to the next key: a lowest allowed 10 turns a typed 85 into
// 100, an emptied field that fills with 1 turns 101 into 1101 (BL716), a largest allowed 255 turns 1255 into 255.
// So for each number field that is shown (`input[type=number]` and text fields that ask for a number pad), as the
// page opens and with each of the header's workspaces open in turn: click it, select what it shows, type a number
// with one digit more than it showed, key by key at a person's pace, and read the field: it must hold exactly what
// was typed, whatever its limits (a number outside them is marked, and settles only when the field is left). Then
// Tab leaves the field, which must then show a number again, and the value it had is typed back. A field that asks for
// decimals (inputmode="decimal", or any step) gets 1.25 as well: one that keeps the number and not the text turns the
// "1." on the way into a 1, and 1.25 into 125.
// After that the openers of openers.mjs bring out the fields of the page's dialogs, panels and tabs (BL745).
// Nearly all of the row's time is the pause between the keys. A page with many fields is therefore opened twice, and
// its openers' fields are typed in on the second page while the others are on the first (BL764).
//
// `fieldsMark` is handed to `page.evaluate`, so it runs in the browser and can use nothing but its own argument.

import { click, key, type, waitFor } from '../kit/index.mjs';
import { closeDialog } from './openers.mjs';

/** The fields that count: number fields, and text fields that ask a phone for its number pad. */
const FIELDS = 'input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]';
/** A person's pace: with no pause between the keys a field that rewrites its text gets no turn to do it (BL706). */
const PACE = 45;
/** The most fields typed into on one page; the rest are counted in the row's note, never passed in silence. */
const MOST = 120;
/** From this many fields shown as the page opens, its openers get a page of their own. */
const TWO_PAGES = 20;
/** The most faults a row names (PAGES_FIELDS_LIST=99 names them all, to find every field of a page). */
const LIST = Number(process.env.PAGES_FIELDS_LIST) || 6;

// Pages whose fields are left to their own sessions: the row runs and names what it finds, and does not fail. (As
// they open, neither shows a number field. By reading: the three of components/Inl/TraceInspector.tsx and those of
// components/Bench/TrendLength.tsx and SettingsPanel.tsx keep a text of their own while typed in; the "entries"
// field of components/Bench/DebugDialog.tsx brings each key's number inside its limits at once, the fault this
// row is for.)
export const FIELDS_LEFT = {
  '/inl-dnl/main': { since: '2026-12-23', why: 'the INL & DNL analyser is another session\'s: components/Inl' },
  '/instruments/main': { since: '2026-12-23', why: 'Instrument control is another session\'s: components/Bench' },
};

/** Marks the number fields that are shown (not in a closed <details> either) and not yet marked with `data-field-row`, and says what each shows. */
export function fieldsMark({ selector, from }) {
  const out = [];
  let n = from;
  for (const el of document.querySelectorAll(selector)) {
    if (el.dataset.fieldRow !== undefined || el.disabled || el.readOnly) continue;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (box.width < 4 || box.height < 4 || style.visibility === 'hidden' || style.display === 'none' || !el.checkVisibility() || el.closest('[inert], [aria-hidden="true"]')) continue;
    const label = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.getAttribute('title') || el.getAttribute('placeholder')
      || el.closest('label, td, li, div')?.textContent || el.id || el.name || '';
    el.dataset.fieldRow = String(n);
    out.push({ n, name: `${label.trim().replace(/\s+/g, ' ').slice(0, 40) || 'a field without a name'}${el.id ? ` #${el.id}` : ''}`, value: el.value, min: el.min, max: el.max, fraction: el.inputMode === 'decimal' || el.step === 'any' });
    n++;
  }
  return out;
}

/** How many number fields are shown that `fieldsMark` has not marked yet. */
export function fieldsCount(selector) {
  return [...document.querySelectorAll(selector)].filter((el) => {
    const box = el.getBoundingClientRect();
    return el.dataset.fieldRow === undefined && !el.disabled && !el.readOnly && box.width >= 4 && box.height >= 4 && getComputedStyle(el).visibility !== 'hidden' && el.checkVisibility() && !el.closest('[inert], [aria-hidden="true"]');
  }).length;
}

/** What is typed over a field that shows `value`: one digit more than it showed (two to five), from a 1. */
export function fieldText(value) {
  const digits = value.replace(/\D/g, '');
  return `1${digits}2345`.slice(0, Math.min(5, Math.max(2, digits.length + 1)));
}

/**
 * The fields row of one page. `left`: the page's entry in FIELDS_LEFT, when it has one; `openers`: its list in
 * openers.mjs; `another()`: opens the same page once more and gives `{ page, end }`, where `end()` closes it and gives
 * what went wrong on it.
 */
export async function fieldsRow(first, notes, { left, openers = [], another = null } = {}) {
  const count = { tried: 0, unreached: 0, over: 0 };
  const shown = openers.length && another ? await first.evaluate(fieldsCount, FIELDS) : 0;
  let parts;
  if (shown >= TWO_PAGES) {
    const second = async () => {
      const { page, end } = await another();
      let part = null, wrong;
      try { part = await typeInto(page, notes, count, { openers, asOpened: false }); } finally { wrong = await end(); }
      part.bad.push(...wrong);
      return part;
    };
    const both = await Promise.allSettled([typeInto(first, notes, count, {}), second()]);
    const failed = both.find((x) => x.status === 'rejected');
    if (failed) throw failed.reason;
    parts = both.map((x) => x.value);
  } else parts = [await typeInto(first, notes, count, { openers })];

  const bad = parts.flatMap((p) => p.bad);
  const { tried, unreached, over } = count;
  const opened = parts[0].opened;
  if (openers.length) {
    const { names, before } = parts.at(-1);
    const asOpened = parts.length > 1 ? parts[0].tried : before;
    notes.push(`${asOpened} as the page opens, ${tried - asOpened} behind ${names.length} of ${openers.length} openers${parts.length > 1 ? ' on a page of their own' : ''}: ${names.join(', ')}`);
  }
  notes.push(`${tried} number field${tried === 1 ? '' : 's'} typed in${opened ? `, ${opened} workspaces opened` : ''}${unreached ? `, ${unreached} not reached` : ''}${over ? `, ${over} more not tried (the first ${MOST} are)` : ''}`);
  if (left) {
    notes.push(bad.length ? `LEFT since ${left.since} (${left.why}): ${bad.join(' | ').slice(0, 1200)}` : tried ? 'FIELDS_LEFT still names this page, whose fields are right now: take it out' : `left since ${left.since} (${left.why})`);
    return [];
  }
  return bad.length > LIST ? [...bad.slice(0, LIST), `and ${bad.length - LIST} more number fields that do not keep what is typed`] : bad;
}

/**
 * Types into the fields of a page as it opens and of its workspaces, then into those of its openers. With `asOpened`
 * false the former are only marked, so that an opener still has to bring out a field of its own. `count` is shared by
 * the two pages of a row; what comes back is this page's part.
 */
async function typeInto(page, notes, count, { openers = [], asOpened = true }) {
  const bad = [];
  let tried = 0;
  let marked = 0;
  const value = (loc) => loc.inputValue({ timeout: 2000 });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  const view = async (where, typing = true) => {
    const fields = await page.evaluate(fieldsMark, { selector: FIELDS, from: marked });
    marked += fields.length;
    if (!typing) return;
    for (const f of fields) {
      if (count.tried >= MOST) { count.over++; continue; }
      const loc = page.locator(`[data-field-row="${f.n}"]`);
      const name = `"${f.name}"${where ? ` (with ${where} open)` : ''}`;
      const text = fieldText(f.value);
      // A field another field's value took away, or one under something, is not typed in; the row says how many.
      // It is clicked first and gets a moment, as a person's hand needs to go from the mouse to the keys: a field that
      // selects its text just after the click would otherwise select the first key with it.
      try {
        await click(page, loc, { timeout: 2500 });
        await frames();
        await type(page, loc, text, { delay: PACE, timeout: 2500 });
      } catch (e) { count.unreached++; if (process.env.PAGES_SAY === 'fields') notes.push(`${name} not reached: ${String(e?.message ?? e).split('\n')[0].slice(0, 160)}`); continue; }
      tried++;
      count.tried++;
      let got;
      try {
        await frames();
        got = await value(loc);
      } catch { bad.push(`${name} went away while ${text} was typed over ${f.value || 'nothing'}`); continue; }
      if (f.fraction && got === text) {
        try {
          await type(page, loc, '1.25', { delay: PACE, timeout: 2500 });
          await frames();
          const part = await value(loc);
          if (part !== '1.25') bad.push(`${name}: 1.25 typed over it key by key reads ${part === '' ? 'nothing' : part}`);
        } catch { bad.push(`${name} went away while 1.25 was typed in it`); continue; }
      }
      if (got !== text) bad.push(`${name} showed ${f.value || 'nothing'}; ${text} typed over it key by key reads ${got === '' ? 'nothing' : got}${f.min || f.max ? ` (its limits: ${f.min || 'none'} to ${f.max || 'none'})` : ''}`);
      await key(page, 'Tab');
      try {
        await frames();
        const after = await value(loc);
        if (got === text && (after.trim() === '' || !Number.isFinite(Number(after.replace(',', '.').replace(/[^\d.eE+-]/g, ''))))) bad.push(`${name} shows ${after === '' ? 'nothing' : `"${after}"`} once it is left with ${text} typed in it`);
        // The value it had goes back, so the next field and the next row meet the page as it opened.
        await type(page, loc, f.value, { delay: 0, timeout: 2500 });
        await key(page, 'Tab');
      } catch { /* the field went away when it settled: nothing to put back */ }
    }
  };

  await view('', asOpened);
  const tabs = page.locator('header [role="tablist"] [role="tab"]:not([disabled])');
  const inHeader = await tabs.count();
  let opened = 0;
  for (let i = 1; i <= inHeader; i++) {
    const tab = tabs.nth(i % inHeader); // the first one last, so the page ends as it opened
    if (inHeader === 1 || !(await tab.isVisible())) continue;
    const label = ((await tab.innerText()) ?? '').trim().replace(/\s+/g, ' ');
    await click(page, tab, { timeout: 20_000 });
    await waitFor(`the workspace "${label}" open`, async () => (await tab.getAttribute('aria-selected')) === 'true', { timeout: 20_000, every: 60 });
    await view(`"${label}"`, asOpened);
    opened++;
  }
  const before = tried;
  const names = [];
  for (const [name, open] of openers) {
    const had = marked;
    const typed = tried;
    try {
      await open(page);
      await waitFor(`a number field once ${name} is open`, async () => (await page.evaluate(fieldsCount, FIELDS)) > 0, { timeout: 20_000, every: 100 });
      await view(name);
      if (tried === typed && count.tried < MOST) bad.push(`${name}: none of its ${marked - had} number fields could be typed in`);
      await closeDialog(page);
    } catch (e) { bad.push(`${name}: ${String(e?.message ?? e).split('\n')[0].slice(0, 200)}`); if (marked === had) continue; }
    names.push(`${name} ${marked - had}`);
  }
  return { bad, tried, opened, before, names };
}
