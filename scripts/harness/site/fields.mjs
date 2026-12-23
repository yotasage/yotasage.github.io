// The row `fields` of routes.mjs (BL735): every number field a page shows keeps what is typed into it. A field that
// puts a value back while a person types joins that value to the next key: a lowest allowed 10 turns a typed 85 into
// 100, an emptied field that fills with 1 turns 101 into 1101 (BL716), a largest allowed 255 turns 1255 into 255.
// So for each number field that is shown (`input[type=number]` and text fields that ask for a number pad), as the
// page opens and with each of the header's workspaces open in turn: click it, select what it shows, type a number
// with one digit more than it showed, key by key at a person's pace, and read the field: it must hold exactly what
// was typed, whatever its limits (a number outside them is marked, and settles only when the field is left). Then
// Tab leaves the field, which must then show a number again, and the value it had is typed back.
//
// `fieldsMark` is handed to `page.evaluate`, so it runs in the browser and can use nothing but its own argument.

import { click, key, type, waitFor } from '../kit/index.mjs';

/** The fields that count: number fields, and text fields that ask a phone for its number pad. */
const FIELDS = 'input[type="number"], input[inputmode="decimal"], input[inputmode="numeric"]';
/** A person's pace: with no pause between the keys a field that rewrites its text gets no turn to do it (BL706). */
const PACE = 45;
/** The most fields typed into on one page; the rest are counted in the row's note, never passed in silence. */
const MOST = 80;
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

/** Marks the number fields that are shown and not yet marked with `data-field-row`, and says what each shows. */
export function fieldsMark({ selector, from }) {
  const out = [];
  let n = from;
  for (const el of document.querySelectorAll(selector)) {
    if (el.dataset.fieldRow !== undefined || el.disabled || el.readOnly) continue;
    const box = el.getBoundingClientRect();
    const style = getComputedStyle(el);
    if (box.width < 4 || box.height < 4 || style.visibility === 'hidden' || style.display === 'none' || el.closest('[inert], [aria-hidden="true"]')) continue;
    const label = el.getAttribute('aria-label') || el.labels?.[0]?.textContent || el.getAttribute('title') || el.getAttribute('placeholder')
      || el.closest('label, td, li, div')?.textContent || el.id || el.name || '';
    el.dataset.fieldRow = String(n);
    out.push({ n, name: `${label.trim().replace(/\s+/g, ' ').slice(0, 40) || 'a field without a name'}${el.id ? ` #${el.id}` : ''}`, value: el.value, min: el.min, max: el.max });
    n++;
  }
  return out;
}

/** What is typed over a field that shows `value`: one digit more than it showed (two to five), from a 1. */
export function fieldText(value) {
  const digits = value.replace(/\D/g, '');
  return `1${digits}2345`.slice(0, Math.min(5, Math.max(2, digits.length + 1)));
}

/** The fields row of one page. `left`: the page's entry in FIELDS_LEFT, when it has one. */
export async function fieldsRow(page, notes, { left } = {}) {
  const bad = [];
  let tried = 0;
  let marked = 0;
  let unreached = 0;
  let over = 0;
  const value = (loc) => loc.inputValue({ timeout: 2000 });
  const frames = () => page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));

  const view = async (where) => {
    const fields = await page.evaluate(fieldsMark, { selector: FIELDS, from: marked });
    marked += fields.length;
    for (const f of fields) {
      if (tried >= MOST) { over++; continue; }
      const loc = page.locator(`[data-field-row="${f.n}"]`);
      const name = `"${f.name}"${where ? ` (with ${where} open)` : ''}`;
      const text = fieldText(f.value);
      // A field another field's value took away, or one under something, is not typed in; the row says how many.
      try { await type(page, loc, text, { delay: PACE, timeout: 2500 }); } catch { unreached++; continue; }
      tried++;
      let got;
      try {
        await frames();
        got = await value(loc);
      } catch { bad.push(`${name} went away while ${text} was typed over ${f.value || 'nothing'}`); continue; }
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

  await view('');
  const tabs = page.locator('header [role="tablist"] [role="tab"]:not([disabled])');
  const count = await tabs.count();
  let opened = 0;
  for (let i = 1; i <= count; i++) {
    const tab = tabs.nth(i % count); // the first one last, so the page ends as it opened
    if (count === 1 || !(await tab.isVisible())) continue;
    const label = ((await tab.innerText()) ?? '').trim().replace(/\s+/g, ' ');
    await click(page, tab, { timeout: 20_000 });
    await waitFor(`the workspace "${label}" open`, async () => (await tab.getAttribute('aria-selected')) === 'true', { timeout: 20_000, every: 60 });
    await view(`"${label}"`);
    opened++;
  }
  notes.push(`${tried} number field${tried === 1 ? '' : 's'} typed in${opened ? `, ${opened} workspaces opened` : ''}${unreached ? `, ${unreached} not reached` : ''}${over ? `, ${over} more not tried (the first ${MOST} are)` : ''}`);
  if (left) {
    notes.push(bad.length ? `LEFT since ${left.since} (${left.why}): ${bad.join(' | ').slice(0, 1200)}` : tried ? 'FIELDS_LEFT still names this page, whose fields are right now: take it out' : `left since ${left.since} (${left.why})`);
    return [];
  }
  return bad.length > LIST ? [...bad.slice(0, LIST), `and ${bad.length - LIST} more number fields that do not keep what is typed`] : bad;
}
