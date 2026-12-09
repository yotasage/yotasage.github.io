// ANSI / ECMA-48 escape sequences for the serial monitor's terminal interpretation (S2). Framework-free.
//
// `EscParser` recognises every escape sequence byte by byte (CSI with parameters and sub-parameters, two-character
// escapes, and the strings OSC, DCS, SOS, PM, APC up to BEL or ST). The line splitter (lines.ts) acts on SGR (colours
// and attributes through `Pen`), erase in line and the clear codes (D32); every other sequence is dropped from the
// text and counted (`dropped`); the raw logger keeps the bytes. Styles are interned in a `StyleTable` so a line keeps
// only (offset, style id) runs.

// --- styles --------------------------------------------------------------------------------------------------------

export const BOLD = 1;
export const DIM = 2;
export const ITALIC = 4;
export const UNDERLINE = 8;
export const BLINK = 16;
export const INVERSE = 32;
export const HIDDEN = 64;
export const STRIKE = 128;
/** Not SGR: the characters are a D3 mark (a control character or bad bytes), so the view can show them apart. */
export const MARK = 256;

/** A colour: 0 is the default; 1–256 the palette index + 1 (0–15 the theme's 16 colours, 16–255 xterm's cube and
 * greys); `TRUE_COLOUR | rgb` a 24-bit colour. */
export const TRUE_COLOUR = 0x1000000;

export const isTrueColour = (c: number): boolean => c >= TRUE_COLOUR;
/** Palette index of a palette colour (−1 for the default or a 24-bit colour). */
export const paletteIndex = (c: number): number => (c >= 1 && c <= 256 ? c - 1 : -1);

/** RGB (0xRRGGBB) of xterm palette entries 16–255 (the 6×6×6 cube and 24 greys); 0–15 belong to the theme. */
export function xterm256(i: number): number {
  if (i >= 232) {
    const v = 8 + (i - 232) * 10;
    return (v << 16) | (v << 8) | v;
  }
  const k = i - 16;
  const lv = (n: number) => (n === 0 ? 0 : 55 + n * 40);
  return (lv(Math.floor(k / 36)) << 16) | (lv(Math.floor(k / 6) % 6) << 8) | lv(k % 6);
}

/** Nearest xterm palette entry (16–255) to a 24-bit colour, as a colour value (index + 1). */
function quantise(c: number): number {
  if (c < TRUE_COLOUR) return c;
  const rgb = c - TRUE_COLOUR;
  const r = rgb >> 16, g = (rgb >> 8) & 255, b = rgb & 255;
  const step = (v: number) => (v < 48 ? 0 : v < 115 ? 1 : Math.min(5, Math.floor((v - 35) / 40)));
  const cube = 16 + 36 * step(r) + 6 * step(g) + step(b);
  const grey = 232 + Math.max(0, Math.min(23, Math.round(((r + g + b) / 3 - 8) / 10)));
  const d = (x: number) => {
    const y = xterm256(x);
    return ((y >> 16) - r) ** 2 + (((y >> 8) & 255) - g) ** 2 + ((y & 255) - b) ** 2;
  };
  return (d(grey) < d(cube) ? grey : cube) + 1;
}

export const MAX_STYLES = 65536;

/** Interned styles; id 0 is the default (no colour, no attribute). At most `MAX_STYLES`: when full, 24-bit colours
 * are quantised to the 256 palette, and if that is not there either the style keeps only its attributes (D38). */
export class StyleTable {
  fg = new Uint32Array(64);
  bg = new Uint32Array(64);
  attrs = new Uint16Array(64);
  size = 1;
  private readonly ids = new Map<string, number>();

  intern(fg: number, bg: number, attrs: number): number {
    if (fg === 0 && bg === 0 && attrs === 0) return 0;
    const key = `${fg},${bg},${attrs}`;
    const id = this.ids.get(key);
    if (id !== undefined) return id;
    if (this.size >= MAX_STYLES) {
      const qf = quantise(fg), qb = quantise(bg);
      if (qf !== fg || qb !== bg) return this.intern(qf, qb, attrs);
      if (fg !== 0 || bg !== 0) return this.intern(0, 0, attrs);
      return 0;
    }
    if (this.size === this.fg.length) {
      const n = Math.min(MAX_STYLES, this.size * 2);
      const f = new Uint32Array(n), b = new Uint32Array(n), a = new Uint16Array(n);
      f.set(this.fg);
      b.set(this.bg);
      a.set(this.attrs);
      this.fg = f;
      this.bg = b;
      this.attrs = a;
    }
    const n = this.size++;
    this.fg[n] = fg;
    this.bg[n] = bg;
    this.attrs[n] = attrs;
    this.ids.set(key, n);
    return n;
  }

  /** The same style with `MARK` added. */
  marked(id: number): number {
    return this.intern(this.fg[id], this.bg[id], this.attrs[id] | MARK);
  }
}

/** The current SGR state (carried across lines and chunks, as a terminal does). */
export class Pen {
  fg = 0;
  bg = 0;
  attrs = 0;

  reset(): void {
    this.fg = 0;
    this.bg = 0;
    this.attrs = 0;
  }

  /** Applies an SGR sequence's parameters (−1 = empty, read as 0); `sub[i]` is 1 when parameter i followed a ':'. */
  apply(params: Int32Array, sub: Uint8Array, n: number): void {
    if (n === 0) {
      this.reset();
      return;
    }
    for (let i = 0; i < n; i++) {
      const p = params[i] < 0 ? 0 : params[i];
      // Sub-parameters of this parameter: i+1 .. j-1.
      let j = i + 1;
      while (j < n && sub[j] === 1) j++;
      const subs = j - i - 1;
      if (p === 38 || p === 48 || p === 58) {
        let colour = -1;
        if (subs > 0) {
          const kind = params[i + 1];
          if (kind === 5 && subs >= 2) colour = palette(params[i + 2]);
          else if (kind === 2 && subs >= 5) colour = rgb(params[i + 3], params[i + 4], params[i + 5]);
          else if (kind === 2 && subs === 4) colour = rgb(params[i + 2], params[i + 3], params[i + 4]);
          i = j - 1;
        } else {
          const kind = i + 1 < n ? params[i + 1] : -1;
          if (kind === 5) {
            colour = i + 2 < n ? palette(params[i + 2]) : -1;
            i += 2;
          } else if (kind === 2) {
            colour = i + 4 < n ? rgb(params[i + 2], params[i + 3], params[i + 4]) : -1;
            i += 4;
          } else {
            i = n; // an unknown colour form: the rest cannot be read safely
          }
        }
        if (colour >= 0) {
          if (p === 38) this.fg = colour;
          else if (p === 48) this.bg = colour;
        }
        continue;
      }
      if (subs > 0) {
        if (p === 4) this.attrs = params[i + 1] > 0 ? this.attrs | UNDERLINE : this.attrs & ~UNDERLINE;
        i = j - 1;
        continue;
      }
      if (p >= 30 && p <= 37) this.fg = p - 30 + 1;
      else if (p >= 40 && p <= 47) this.bg = p - 40 + 1;
      else if (p >= 90 && p <= 97) this.fg = p - 90 + 9;
      else if (p >= 100 && p <= 107) this.bg = p - 100 + 9;
      else {
        switch (p) {
          case 0: this.reset(); break;
          case 1: this.attrs |= BOLD; break;
          case 2: this.attrs |= DIM; break;
          case 3: this.attrs |= ITALIC; break;
          case 4: case 21: this.attrs |= UNDERLINE; break;
          case 5: case 6: this.attrs |= BLINK; break;
          case 7: this.attrs |= INVERSE; break;
          case 8: this.attrs |= HIDDEN; break;
          case 9: this.attrs |= STRIKE; break;
          case 22: this.attrs &= ~(BOLD | DIM); break;
          case 23: this.attrs &= ~ITALIC; break;
          case 24: this.attrs &= ~UNDERLINE; break;
          case 25: this.attrs &= ~BLINK; break;
          case 27: this.attrs &= ~INVERSE; break;
          case 28: this.attrs &= ~HIDDEN; break;
          case 29: this.attrs &= ~STRIKE; break;
          case 39: this.fg = 0; break;
          case 49: this.bg = 0; break;
          default: break; // fonts, frames, overline, underline colour reset (59): no effect here
        }
      }
    }
  }
}

const palette = (v: number): number => (v >= 0 && v <= 255 ? v + 1 : -1);
const rgb = (r: number, g: number, b: number): number =>
  r >= 0 && r <= 255 && g >= 0 && g <= 255 && b >= 0 && b <= 255 ? TRUE_COLOUR + ((r << 16) | (g << 8) | b) : -1;

// --- the escape sequence parser ------------------------------------------------------------------------------------

export const ESC_GROUND = 0;
const ESC_ESC = 1;
const ESC_INTER = 2;
const ESC_CSI = 3;
const ESC_STRING = 4;
const ESC_STRING_ESC = 5;

/** `step` results. */
export const ESC_CONSUMED = 0;
/** A CSI sequence ended: `final`, `params`, `sub`, `count`, `priv`, `intermediate` hold it. */
export const ESC_CSI_DONE = 1;
/** A sequence other than CSI ended (already counted in `dropped`). */
export const ESC_DONE = 2;
/** The sequence was abandoned (counted in `dropped`); the byte given is not part of it: process it as usual. */
export const ESC_REPLAY = 3;
/** The byte is a control inside a sequence: execute it as usual; the sequence goes on (as VT terminals do). */
export const ESC_EXEC = 4;

const MAX_PARAMS = 32;
const MAX_CSI = 256;
const MAX_STRING = 4096;

export class EscParser {
  state = ESC_GROUND;
  readonly params = new Int32Array(MAX_PARAMS);
  readonly sub = new Uint8Array(MAX_PARAMS);
  count = 0;
  final = 0;
  /** A private marker (`?`, `<`, `=`, `>`) came first. */
  priv = false;
  /** An intermediate byte or a misplaced marker came: not a plain sequence. */
  intermediate = false;
  /** Sequences dropped from the text (every one but those the splitter acts on). */
  dropped = 0;
  private len = 0;
  private cur = -1;
  private nextSub = 0;

  /** Called on ESC in the ground state. */
  begin(): void {
    this.state = ESC_ESC;
    this.len = 0;
  }

  reset(): void {
    this.state = ESC_GROUND;
  }

  private startCsi(): void {
    this.state = ESC_CSI;
    this.count = 0;
    this.cur = -1;
    this.nextSub = 0;
    this.priv = false;
    this.intermediate = false;
  }

  private pushParam(): void {
    if (this.count < MAX_PARAMS) {
      this.params[this.count] = this.cur;
      this.sub[this.count] = this.nextSub;
      this.count++;
    }
    this.cur = -1;
  }

  step(b: number): number {
    this.len++;
    switch (this.state) {
      case ESC_ESC:
        if (b === 0x5b) {
          this.startCsi();
          return ESC_CONSUMED;
        }
        if (b === 0x5d || b === 0x50 || b === 0x58 || b === 0x5e || b === 0x5f) {
          this.state = ESC_STRING;
          return ESC_CONSUMED;
        }
        if (b >= 0x20 && b <= 0x2f) {
          this.state = ESC_INTER;
          return ESC_CONSUMED;
        }
        if (b >= 0x30 && b <= 0x7e) return this.done();
        return this.control(b);
      case ESC_INTER:
        if (b >= 0x20 && b <= 0x2f) return ESC_CONSUMED;
        if (b >= 0x30 && b <= 0x7e) return this.done();
        return this.control(b);
      case ESC_CSI:
        if (b >= 0x30 && b <= 0x39) {
          const v = (this.cur < 0 ? 0 : this.cur) * 10 + (b - 0x30);
          this.cur = v > 65535 ? 65535 : v;
        } else if (b === 0x3b || b === 0x3a) {
          this.pushParam();
          this.nextSub = b === 0x3a ? 1 : 0;
        } else if (b >= 0x3c && b <= 0x3f) {
          if (this.len === 2) this.priv = true;
          else this.intermediate = true;
        } else if (b >= 0x20 && b <= 0x2f) {
          this.intermediate = true;
        } else if (b >= 0x40 && b <= 0x7e) {
          if (this.cur >= 0 || this.count > 0 || this.nextSub === 1) this.pushParam();
          this.final = b;
          this.state = ESC_GROUND;
          return ESC_CSI_DONE;
        } else if (b === 0x7f) {
          return ESC_CONSUMED;
        } else {
          return this.control(b);
        }
        if (this.len > MAX_CSI) {
          this.state = ESC_GROUND;
          this.dropped++;
        }
        return ESC_CONSUMED;
      case ESC_STRING:
        if (b === 0x07) return this.done();
        if (b === 0x1b) {
          this.state = ESC_STRING_ESC;
          return ESC_CONSUMED;
        }
        if (b === 0x18 || b === 0x1a) return this.done();
        if (b === 0x0a || b === 0x0d || this.len > MAX_STRING) return this.abandon();
        return ESC_CONSUMED;
      case ESC_STRING_ESC:
        if (b === 0x5c) return this.done();
        this.dropped++;
        this.state = ESC_ESC;
        this.len = 0;
        return this.step(b);
      default:
        return ESC_REPLAY;
    }
  }

  /** A byte outside the grammar of ESC, ESC-intermediate or CSI. */
  private control(b: number): number {
    if (b === 0x1b) {
      this.dropped++;
      this.state = ESC_ESC;
      this.len = 0;
      return ESC_CONSUMED;
    }
    if (b === 0x18 || b === 0x1a) return this.done();
    if (b < 0x20) return ESC_EXEC;
    return this.abandon();
  }

  private done(): number {
    this.state = ESC_GROUND;
    this.dropped++;
    return ESC_DONE;
  }

  private abandon(): number {
    this.state = ESC_GROUND;
    this.dropped++;
    return ESC_REPLAY;
  }

  /** Parameter `i` with a default for empty or missing ones. */
  param(i: number, dflt: number): number {
    return i < this.count && this.params[i] >= 0 ? this.params[i] : dflt;
  }
}
