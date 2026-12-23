// Area `rules` of the serial monitor's `npm run ui` (S5b): colour rules (D104, D129), edited in Inspector › Colour rules
// since S6d2 (D323; Colours on the toolbar opens it, Escape closes it). The booting gadget's example
// rules colour its ERROR and WARN lines; a suggestion colours its matches only; a new rule on the prompt, its target
// and on/off with undo; the colours follow the theme; the rules are kept after a reload; and frames stay smooth while
// following the fire hose with a rule that colours half its lines.
import { record } from './lib.mjs';
import { f1, openArea, pct, shot, startFrames, stopFrames, waitFor } from './ui-lib.mjs';

const G = 'rules';

/** The inline colours of the drawn rows whose text matches `re`: [{ text, fg: [span colours], bg: [...] }]. */
function painted(page, re) {
  return page.evaluate((src) => {
    const r = new RegExp(src);
    return [...document.querySelectorAll('[data-testid=serial-rows] > div')]
      .filter((x) => !x.hidden && r.test(x.children[2]?.textContent ?? ''))
      .map((x) => {
        const spans = [...x.children[2].children];
        return { text: x.children[2].textContent, fg: spans.map((s) => s.style.color), bg: spans.map((s) => s.style.backgroundColor), cs: spans.map((s) => getComputedStyle(s).color) };
      });
  }, re.source);
}

export async function runRules(browser, base, bundle) {
  const { context, page } = await openArea(browser, base, G, { bundle });
  try {
    await page.waitForSelector('[data-testid=serial-start]', { timeout: 15000 });
    await page.click('[data-device=booting-gadget]');
    await waitFor(page, async () => (await painted(page, /gadget> /)).length > 0, 20000);
    const err = await painted(page, /ERROR/);
    const warn = await painted(page, /WARN/);
    const red = 'rgb(220, 38, 38)', amber = 'rgb(187, 129, 0)';
    record(G, "the example's rules colour ERROR and WARN lines", err.length > 0 && err.every((r) => r.fg.every((c) => c === red)) && warn.length > 0 && warn.every((r) => r.fg.every((c) => c === amber)),
      `${err.length} ERROR rows ${err[0]?.fg[0]}, ${warn.length} WARN rows ${warn[0]?.fg[0]}`);
    const label = await page.textContent('[data-testid=serial-tb-colours]');
    record(G, 'Colours counts the rules on', /\(2\)/.test(label ?? ''), `"${label}"`);

    // A suggestion: ok/pass in green, matches only. S6d2 (D323): Colours opens Inspector › Colour rules, their one home.
    await page.click('[data-testid=serial-tb-colours]');
    await page.waitForSelector('#serial-right-pane [data-testid=serial-rules]');
    const sugg = page.locator('[data-testid=serial-rule-suggest]').filter({ hasText: /ok/ });
    await sugg.click();
    await page.waitForTimeout(200);
    const ok = await painted(page, /\bOK\b/);
    const green = ok.flatMap((r) => r.fg.filter((c) => c === 'rgb(0, 158, 115)')).length;
    const plain = ok.flatMap((r) => r.fg.filter((c) => c === '')).length;
    record(G, 'suggestion "ok, pass" colours its matches only', ok.length > 0 && green >= ok.length && plain > 0, `${ok.length} rows, ${green} green spans, ${plain} plain`);

    // A new rule on the prompt: text, then background; off and Ctrl+Z.
    await page.click('[data-testid=serial-rule-add]');
    const rows = page.locator('[data-testid=serial-rule]');
    const last = rows.nth((await rows.count()) - 1);
    await last.locator('[data-testid=serial-rule-text]').fill('gadget');
    await page.waitForTimeout(150);
    const fgP = (await painted(page, /gadget> /))[0];
    await last.locator('[data-testid=serial-rule-target]').selectOption('bg');
    await page.waitForTimeout(150);
    const bgP = (await painted(page, /gadget> /))[0];
    await last.locator('input[type=checkbox]').uncheck();
    await page.waitForTimeout(150);
    const offP = (await painted(page, /gadget> /))[0];
    await page.keyboard.press('Escape');
    await page.locator('[data-testid=serial-scroller]').focus();
    await page.keyboard.press('Control+z');
    await page.waitForTimeout(150);
    const backP = (await painted(page, /gadget> /))[0];
    record(G, 'a new rule: text, background, off, Ctrl+Z on again', fgP?.fg.includes(red) && bgP?.bg.includes(red) && !offP?.bg.includes(red) && backP?.bg.includes(red),
      `fg ${fgP?.fg.join(',')}; bg ${bgP?.bg.join(',')}; off ${offP?.bg.join(',')}; undo ${backP?.bg.join(',')}`);
    await shot(page, 'rules-1440-light');

    // The theme's colours: the same rule in Dark is the dark set's red.
    await page.click('[data-testid=serial-theme-dark]');
    await waitFor(page, async () => (await page.evaluate(() => document.documentElement.dataset.dsTheme)) === 'dark', 3000);
    await page.waitForTimeout(250);
    // a swatch slot (the WARN rule's amber, light slot 1) is drawn as the dark set's slot
    const dark = (await painted(page, /WARN/))[0];
    record(G, 'rule colours follow the theme', !!dark && dark.fg[0] === 'rgb(230, 159, 0)', `light ${amber}, dark ${dark?.fg[0]}`);
    await shot(page, 'rules-1440-dark');
    await page.click('[data-testid=serial-theme-light]');

    // BL668 (D727): a rule the terminal turned off as too slow says so on the rule and in the status line, the other
    // rules colour on, and "Turn on again" brings it back. The rule's regex backtracks about 2^n times on a run of n
    // a's that does not end its line (over 250 ms for 26: turned off at once, D721).
    {
      await page.click('[data-testid=serial-tb-colours]');
      await page.waitForSelector('#serial-right-pane [data-testid=serial-rules]');
      await page.click('[data-testid=serial-rule-add]');
      const rs = page.locator('[data-testid=serial-rule]');
      const mine = rs.nth((await rs.count()) - 1);
      await mine.locator('[data-testid=serial-rule-regex]').click();
      await mine.locator('[data-testid=serial-rule-target]').selectOption('bg');
      await mine.locator('[data-testid=serial-rule-text]').fill('(a+)+$');
      const sendLine = async (text) => {
        await page.fill('[data-testid=serial-send-field]', text);
        await page.press('[data-testid=serial-send-field]', 'Enter');
      };
      const notes = () => page.locator('[data-testid=serial-rule-slow]').count();
      const quiet = await notes();
      await sendLine(`${'a'.repeat(26)}!`);
      const note = await waitFor(page, async () => ((await mine.locator('[data-testid=serial-rule-slow]').count()) ? mine.locator('[data-testid=serial-rule-slow]').textContent() : null), 60000, 200);
      const said = (await page.textContent('[data-testid=serial-status-message]')) ?? '';
      const warnOn = (await painted(page, /WARN/))[0];
      // the slow line out of the terminal, then "Turn on again": the note goes, and the rule colours a line it is quick on
      await page.click('[data-testid=serial-clear]');
      await mine.locator('[data-testid=serial-rule-resume]').click();
      const gone = await waitFor(page, async () => (await notes()) === 0, 4000);
      await sendLine('aaa');
      const again = await waitFor(page, async () => (await painted(page, /aaa$/)).some((r) => r.bg.includes(red)), 8000);
      const stays = (await notes()) === 0;
      record(G, 'BL668: a rule turned off as too slow says so on the rule and in the status line, the other rules colour on, and Turn on again brings it back',
        quiet === 0 && /Turned off: one line took \d+ ms/.test(note ?? '') && /turned off for being slow: \(a\+\)\+\$/.test(said) && warnOn?.fg[0] === amber && !!gone && !!again && stays,
        `before ${quiet} notes; note "${(note ?? '').slice(0, 60)}"; status "${said.slice(0, 70)}"; WARN ${warnOn?.fg[0]}; after Turn on again: note gone ${!!gone}, aaa coloured ${!!again}, still on ${stays}`);
      await mine.locator('[data-testid=serial-rule-remove]').click();
      await page.keyboard.press('Escape');
    }

    // Kept after a reload.
    await page.reload({ waitUntil: 'load' });
    await page.waitForSelector('[data-testid=serial-shell]');
    const kept = await page.textContent('[data-testid=serial-tb-colours]');
    record(G, 'rules kept after a reload', /\(4\)/.test(kept ?? ''), `"${kept}"`);

    // Frames while following the fire hose with a rule on half its lines (D104's budget, B-RATE).
    await page.click('[data-device=fire-hose]');
    await page.click('[data-testid=serial-tb-colours]');
    await page.click('[data-testid=serial-rule-add]');
    const r2 = page.locator('[data-testid=serial-rule]');
    const n = await r2.count();
    await r2.nth(n - 1).locator('[data-testid=serial-rule-regex]').click();
    await r2.nth(n - 1).locator('[data-testid=serial-rule-text]').fill('[02468] [A-Z]');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(1500);
    await startFrames(page);
    await page.waitForTimeout(4000);
    const fr = await stopFrames(page);
    const coloured = (await painted(page, /^\d{9}[02468] /)).filter((r) => r.fg.includes(red)).length;
    record(G, 'frames following the fire hose with rules on', fr.length > 100 && pct(fr, 95) <= 20 && coloured > 5, `${fr.length} frames p95 ${f1(pct(fr, 95))}, max ${f1(Math.max(...fr))} ms (p95 ≤ 20); ${coloured} rows coloured`);
  } finally {
    await context.close();
  }
}
