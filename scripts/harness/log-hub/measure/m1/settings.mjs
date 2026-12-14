// Reads back what a throwaway Chromium profile took of the settings the kit writes (notes-M3.md): the toggles and radio buttons of the
// performance settings page, the profile's Local State and Preferences as the browser holds them, and the flags whose names or texts match.
//   node settings.mjs edge|chrome [--local-state '{json}'] [--prefs '{json}'] [--flags "--a --b"] [--grep "memory saver|discard"]
import { launch, sleep } from './browsers.mjs';

const args = process.argv.slice(2), key = args[0] || 'chrome';
const opt = (name, d) => { const i = args.indexOf('--' + name); return i > 0 ? args[i + 1] : d; };
const localState = { ...JSON.parse(opt('local-state', '{}')), internal_only_uis_enabled: true };
const prefs = JSON.parse(opt('prefs', 'null')), flags = opt('flags', '').split(' ').filter(Boolean);
const grep = new RegExp(opt('grep', 'memory saver|discard|freez|sleeping|high.efficiency|performance'), 'i');
const br = await launch(key, { port: 8802, localState, prefs, flags });
// Every element inside shadow roots that is a toggle, checkbox or radio button: its label and whether it is on.
const controls = `(() => { const out = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot);
  const tag = el.tagName.toLowerCase(); if (/^(settings-toggle-button|cr-toggle|cr-checkbox|cr-radio-button|controlled-radio-button|settings-dropdown-menu)$/.test(tag)) {
    const label = (el.getAttribute('label') || el.getAttribute('aria-label') || el.label || el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 90);
    out.push(\`\${tag} [\${label}] checked=\${el.checked ?? el.hasAttribute('checked')} \${el.pref ? 'pref=' + el.pref.key + '=' + JSON.stringify(el.pref.value) : ''}\`); } } };
  walk(document); return out; })()`;
const page = async (url, expr, wait = 3000) => { const t = await br.open(url, { bounds: { x: 20, y: 20, w: 900, h: 700 } }); await sleep(wait); const r = await br.ev(t, expr).catch((e) => `error: ${e.message}`); await br.close(t).catch(() => {}); return r; };
const pick = (o, re) => { const r = {}; const walk = (x, p) => { if (x && typeof x === 'object' && !Array.isArray(x)) for (const [k, v] of Object.entries(x)) walk(v, p ? `${p}.${k}` : k); else if (re.test(p) && !/\.metadata/.test(p)) r[p.replace(/\.value$/, "")] = x; }; walk(o, ""); return r; };
try {
  await br.closeStartup().catch(() => {});
  console.log(br.version);
  const ls = await page(`${key}://local-state`, 'document.body.innerText', 1500);
  console.log('Local State, matching keys:', JSON.stringify(pick(JSON.parse(ls), /performance_tuning|sleeping|tab_stats|discard|efficien|memory/i), null, 1));
  const pr = await page(`${key}://prefs-internals`, 'document.body.innerText', 1500);
  try { console.log('Preferences, matching keys:', JSON.stringify(pick(JSON.parse(pr), /performance_tuning|sleeping_tabs|perf_center|efficien|memory_saver|tab_discard|discard|startup_boost|resource/i), null, 1)); } catch { console.log('prefs-internals:', String(pr).slice(0, 200)); }
  const settingsUrl = key === 'edge' ? 'edge://settings/system/managePerformance' : 'chrome://settings/performance';
  console.log(`${settingsUrl}:`, JSON.stringify(await page(settingsUrl, controls, 4000).catch((e) => `not opened: ${e.message}`), null, 1));
  const fl = await page(`${key}://flags`, `(() => { const out = []; const walk = (root) => { for (const el of root.querySelectorAll('*')) { if (el.shadowRoot) walk(el.shadowRoot); if (el.classList && el.classList.contains('experiment') && el.id) { const t = (el.innerText || el.textContent).replace(/\\s+/g, ' ').trim(); if (${grep}.test(el.id + ' ' + t)) out.push(el.id + ': ' + t.slice(0, 300)); } } }; walk(document); return out.length ? out : ['no experiment elements matched; experiments seen: ' + document.querySelectorAll('*').length]; })()`, 4000);
  console.log('flags:', JSON.stringify(fl, null, 1));
} catch (e) { console.log('FAILED', e.message); }
console.log(`${br.version} closed, profile folder removed: ${(await br.quit()) ? 'yes' : 'NO'}`);
process.exit(0);
