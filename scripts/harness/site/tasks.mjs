// One small task per tool with an answer known beforehand (worked out by hand or from the standard named), for
// live.mjs: enough to see that a tool loads its code and calculates, not a check of the tool (that is its own harness).
// `run` does what a visitor does, with the kit's presses (scripts/harness/kit/press.mjs: the field is clicked and the
// text typed key by key, a button is clicked once it is shown and enabled); `answer` (a text or a pattern) must then
// show in the page or in one of its fields, and must not be there before.

import { click as press, type } from '../kit/index.mjs';

const fill = (selector, text) => (page) => type(page, selector, text);
const aria = (name) => `[aria-label="${name}"]`;
const all = (...steps) => async (page) => { for (const s of steps) await s(page); };
const click = (name) => (page) => press(page, page.getByRole('button', { name }).first());

export const TASKS = {
  // 3 V / 2 kΩ = 1.5 mA
  '/calculator/main': { run: fill(aria('Calculator expression input'), '3 V / 2 kOhm'), answer: /1\.5\s*mA/ },
  // EIA-96: 68 is 499, C is × 100
  '/resistor/main': { run: fill('#resistor-input', '68C'), answer: /49\.9\s*kΩ/ },
  '/text-case/main': { run: all(fill(aria('Input'), 'hello big world'), click('snake_case')), answer: 'hello_big_world' },
  // FIPS 180-4's example "abc"
  '/hash/main': { run: fill(aria('Input 1 input'), 'abc'), answer: 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad' },
  '/base-converter/main': { run: fill('#base-source-input', '51966'), answer: /CAFE/i },
  '/timestamp/main': { run: fill('#ts-smart-input', '1700000000'), answer: /2023-11-14T22:13:20/ },
  // R·S + R·S' = R
  '/boolean/main': { run: all(fill('#boolean-expr-input-0', "Q = R*S + R*S'"), click(/^Simplify/)), answer: /^Q = R$/m },
  // d/dx x⁵ at 3 = 5·81
  '/derivative/main': { run: all(fill('#derivative-expr-input', 'x^5'), fill('#derivative-eval-input', '3'), click(/^Solve/)), answer: /\b405\b/ },
  '/integral/main': { run: all(fill('#integral-expr-input', 'cos(13*x)'), click(/^Solve/)), answer: /sin[^a-z]{0,4}13/ },
  '/regex/main': { run: all(fill(aria('Regular expression pattern'), 'b(\\d+)'), fill(aria('Test string input'), 'a1 b22 b333 c4')), answer: /\b2 matches/i },
  '/chmod/main': { run: all(fill('input[placeholder^="755"]', '215'), click(/^Apply/)), answer: '-w---xr-x' },
  // 0.15625 = 1.25 · 2⁻³ in binary32
  '/number-formats/main': { run: fill('#nf-float-dec', '0.15625'), answer: '3E200000' },
  // Fs = f0 · 2¹⁴ / 7
  '/simsetup/main': { run: fill('input[id$="-f0"]', '2000'), answer: '4681142.8571' },
  // 101 · 48 kHz / 4096
  '/stimulus/main': { run: fill(aria('Bin (Ncyc) 1'), '101'), answer: /1\.18359\s*kHz/ },
  '/qrcode/main': { run: fill('input[placeholder="https://example.com"]', 'https://example.org/abc'), answer: /23 characters/ },
  '/color/main': { run: all(fill(aria('R'), '255'), fill(aria('G'), '128'), fill(aria('B'), '0')), answer: /#FF8000/i },
  // Γ = (150 − 50) / (150 + 50) = 0.5
  '/smith-chart/main': { run: all(fill('#smith-f-loadR', '150'), fill('#smith-f-loadX', '0')), answer: /0\.5000\s*∠\s*0°/ },
};
