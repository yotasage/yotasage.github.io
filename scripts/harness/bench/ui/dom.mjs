// Instrument control, the page in a browser: what the checks read from the page, as expressions for `Page.eval`
// (the panels, the files list, widths, the browser's private files), and small helpers on their results. Shared by
// check.mjs and its parts.

export const PANELS = `[...document.querySelectorAll('[data-testid="bench-panel"]')]`;
export const READ_PANELS = `${PANELS}.map((p) => ({
  model: p.querySelector('h3').textContent,
  serial: p.querySelector('header b') ? p.querySelector('header b').textContent : '',
  status: p.dataset.status,
  logging: p.dataset.logging !== undefined,
  pill: p.querySelector('header [data-state]') ? p.querySelector('header [data-state]').dataset.state + ': ' + p.querySelector('header [data-state]').textContent.trim() : '',
  stale: p.hasAttribute('data-stale'),
  age: p.querySelector('[data-live="age"]') ? p.querySelector('[data-live="age"]').textContent : '',
  statusText: p.querySelector('[role="status"]').textContent,
  face: p.dataset.face,
  live: [...p.querySelectorAll('[data-live]')].reduce((o, e) => { const n = e.dataset.live; const k = n.replace(/^[pb]:/, ''); if (!(k in o) || n.startsWith('b:') === (p.dataset.face === 'back')) o[k] = e.textContent; return o; }, {}),
  rateKind: p.querySelector('[data-rate]').dataset.rate,
  rateLabel: p.querySelector('[data-rate] dt').textContent.trim(),
  buttons: [...p.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')),
  text: p.innerText,
}))`;
export const READ_FILES = `(() => {
  const s = document.querySelector('[data-testid="bench-files"]');
  if (!s) return null;
  const h3 = s.querySelector('h3');
  return [...s.querySelectorAll('li')].map((li) => ({
    name: li.firstElementChild.textContent,
    state: li.dataset.state,
    meta: li.children[1].textContent,
    recovered: h3 !== null && (h3.compareDocumentPosition(li) & 4) !== 0,
    buttons: [...li.querySelectorAll('button')].map((b) => b.textContent + (b.disabled ? ' (off)' : '')),
  }));
})()`;
export const OVERFLOW = `({ scroll: document.documentElement.scrollWidth, inner: window.innerWidth })`;
export const OPFS = `(async () => {
  const out = [];
  // BL555: a folder removed while it is walked (a joined \`.parts\` folder of the folder copy) is left out.
  const walk = async (dir, at) => {
    try {
      for await (const [name, h] of dir.entries()) {
        if (h.kind === 'directory') await walk(h, at + name + '/');
        else out.push(at + name);
      }
    } catch (e) {
      if (!e || e.name !== 'NotFoundError') throw e;
    }
  };
  await walk(await navigator.storage.getDirectory(), '');
  return out;
})()`;
export const button = (scope, text) => `[...${scope}.querySelectorAll('button')].find((b) => b.textContent.trim() === ${JSON.stringify(text)})`;
export const LANGUAGE = `[...document.querySelectorAll('button')].find((b) => /NB/.test(b.textContent) && b.querySelector('img') !== null)`;
export const SESSION = `document.querySelector('[data-testid="bench-session"]')`;
export const fileRow = (name) => `[...document.querySelectorAll('[data-testid="bench-files"] li')].find((li) => li.firstElementChild.textContent === ${JSON.stringify(name)})`;
export const count = (text) => Number(String(text ?? '').replace(/[^\d]/g, '') || 'NaN');
export const rowsOf = (meta) => {
  const m = /([\d\s.,  ]+) rows/.exec(meta);
  return m === null ? Number.NaN : count(m[1]);
};
export const numberOf = (name) => {
  const m = /_(\d+)\.[A-Za-z]+$/.exec(name);
  return m === null ? Number.NaN : Number(m[1]);
};

/** The site's theme switch: its three buttons are light, dark and high contrast. */
export const THEME_GROUP = `[...document.querySelectorAll('[role="group"]')].find((g) => g.querySelectorAll('button').length === 3 && [...g.querySelectorAll('button')].every((b) => b.hasAttribute('aria-label') && b.hasAttribute('aria-pressed')))`;

/** The redesign: a view's tab (instruments, files, clocks, diagnostics, settings); `Page.click` on it shows the view. */
export const TAB = (id) => `document.querySelector('[role="tab"][data-tab="${id}"]')`;
