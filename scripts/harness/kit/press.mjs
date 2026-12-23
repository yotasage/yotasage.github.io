// Pressing like a person: a click, typing and a key each wait until the element is shown and enabled, and then use
// the pointer and the keyboard as a visitor does. Nothing is forced and nothing is set by script, so a button that
// is covered, disabled or off the screen fails here as it would for a person. A target is a selector (its first
// match) or a Playwright locator.

import { waitFor } from './wait.mjs';

const locate = (page, target) => (typeof target === 'string' ? page.locator(target).first() : target);
const nameOf = (target) => (typeof target === 'string' ? target : String(target));

/** Waits until the target is there, shown and enabled (and editable, for typing); says which of them it was not. */
async function ready(page, target, doing, timeout, editable = false) {
  const loc = locate(page, target);
  let state = 'not looked at yet';
  await waitFor(`${nameOf(target)} to be shown and enabled, to ${doing}`, async () => {
    try {
      if ((await loc.count()) === 0) { state = 'no such element'; return false; }
      if (!(await loc.isVisible())) { state = 'the element is there but not shown'; return false; }
      if (!(await loc.isEnabled())) { state = 'the element is shown but disabled'; return false; }
      if (editable && !(await loc.isEditable())) { state = 'the element is shown but cannot be edited'; return false; }
      return true;
    } catch (e) {
      state = String(e?.message ?? e).split('\n')[0];
      return false;
    }
  }, { timeout, every: 50, saw: () => state });
  return loc;
}

/** Why Playwright could not press: what covers the element when something does, else its first line. */
function reason(e) {
  const text = String(e?.message ?? e).replace(/\u001b\[\d+m/g, ''); // the call log comes dimmed
  const cover = /^\s*-\s*(.*intercepts pointer events)/m.exec(text);
  return cover ? `it is covered (${cover[1].trim().slice(0, 200)})` : text.split('\n')[0];
}

const act = async (what, target, timeout, t0, fn) => {
  try { await fn(Math.max(1000, timeout - (Date.now() - t0))); } catch (e) { throw new Error(`could not ${what} ${nameOf(target)}: ${reason(e)}`); }
};

/** Clicks with the pointer once the target is shown and enabled. `options` go to Playwright's click, but for `force`. */
export async function click(page, target, { timeout = 5000, ...options } = {}) {
  if (options.force) throw new Error('click: `force` presses what a person cannot; the kit does not');
  const t0 = Date.now();
  const loc = await ready(page, target, 'click it', timeout);
  await act('click', target, timeout, t0, (left) => loc.click({ ...options, timeout: left }));
}

/** Taps with a finger (a context from `phone`), once the target is shown and enabled. */
export async function tap(page, target, { timeout = 5000 } = {}) {
  const t0 = Date.now();
  const loc = await ready(page, target, 'tap it', timeout);
  await act('tap', target, timeout, t0, (left) => loc.tap({ timeout: left }));
}

/**
 * Types into a field as a person does: clicks it, selects what is there (`clear`, on by default) and types over
 * it, pressing the keys of `text` one by one (`delay` ms apart), so the page's key handlers all run.
 */
export async function type(page, target, text, { timeout = 5000, clear = true, delay = 0 } = {}) {
  const t0 = Date.now();
  const loc = await ready(page, target, 'type in it', timeout, true);
  await act('click into', target, timeout, t0, (left) => loc.click({ timeout: left }));
  if (clear) {
    // Typed over the selection, as a person replaces a value: the field is never empty in between (a field that
    // puts its least value back when emptied would otherwise get the new text after that value).
    await page.keyboard.press('ControlOrMeta+a');
    if (text === '') await page.keyboard.press('Delete');
  }
  await page.keyboard.type(text, { delay });
}

/**
 * Presses a key or a combination ('Escape', 'Control+k'). With `on`, first waits for that element to be shown and
 * enabled and moves the keyboard focus to it; without, the key goes to wherever the focus is.
 */
export async function key(page, combo, { on = null, timeout = 5000 } = {}) {
  if (on) {
    const t0 = Date.now();
    const loc = await ready(page, on, `press ${combo} on it`, timeout);
    await act('focus', on, timeout, t0, (left) => loc.focus({ timeout: left }));
  }
  await page.keyboard.press(combo);
}
