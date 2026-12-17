import './i18nRegister/home';
import type { HomeIconName } from '../../components/Home/ToolIcon';
import { PdfTool, TOOL_CATEGORIES } from '../pdf/tools';
import type { TranslationKey } from './translations';

export type CategoryGroupId = 'electronics' | 'math' | 'media' | 'utilities';
export type CategoryFilterId = 'all' | CategoryGroupId;

export interface SiteTool {
  id: string;
  href: string;
  group: CategoryGroupId;
  titleKey: TranslationKey;
  categoryKey: TranslationKey;
  descKey: TranslationKey;
  icon: HomeIconName;
  accentLight: string;
  accentDark: string;
  tagsKey?: TranslationKey;
  searchKeywords?: readonly string[];
  aliases?: readonly string[];
  subTools?: readonly PdfTool[];
  wide?: boolean;
  hardNavigation?: boolean;
}

export const ALL_PDF_TOOLS: readonly PdfTool[] = TOOL_CATEGORIES.flatMap(
  (category) => category.tools,
);

export const POPULAR_PDF_TOOL_IDS: readonly string[] = [
  'reader',
  'merge',
  'split',
  'compress',
  'organize',
  'sign',
  'ocr',
  'pdf-to-images',
  'images-to-pdf',
  'redact',
] as const;

export const CATEGORY_GROUPS: readonly { id: CategoryGroupId; labelKey: TranslationKey }[] = [
  { id: 'electronics', labelKey: 'home.cat.electronics' },
  { id: 'math', labelKey: 'home.cat.math' },
  { id: 'media', labelKey: 'home.cat.media' },
  { id: 'utilities', labelKey: 'home.cat.utilities' },
];

export const SITE_TOOLS: readonly SiteTool[] = [
  // Electronics & RF (9)
  {
    id: 'simsetup',
    href: '/simsetup/main',
    group: 'electronics',
    titleKey: 'home.tool.simsetup.title',
    categoryKey: 'home.tool.simsetup.category',
    descKey: 'home.tool.simsetup.desc',
    icon: 'simsetup',
    accentLight: '#0891b2',
    accentDark: '#3cc4dc',
    tagsKey: 'home.tool.simsetup.tags',
    aliases: ['sim', 'coherent', 'sampling'],
    searchKeywords: [
      'fft', 'coherent', 'adc', 'spice', 'simulation', 'simsetup', 'f0', 'fs', 'ncyc', 'npts', 'sampling', 'nyquist', 'signal', 'dsp',
    ],
  },
  {
    id: 'stimulus',
    href: '/stimulus/main',
    group: 'electronics',
    titleKey: 'home.tool.stimulus.title',
    categoryKey: 'home.tool.stimulus.category',
    descKey: 'home.tool.stimulus.desc',
    icon: 'stimulus',
    accentLight: '#4f46e5',
    accentDark: '#818cf8',
    tagsKey: 'home.tool.stimulus.tags',
    aliases: ['stimulus', 'waveform', 'pwl', 'prbs', 'multitone', 'awg'],
    searchKeywords: [
      'stimulus', 'generator', 'waveform', 'multitone', 'multi-tone', 'schroeder', 'prbs', 'prbs7', 'prbs15', 'prbs31',
      'lfsr', 'ramp', 'triangle', 'sawtooth', 'staircase', 'noise', 'pink', 'white', 'jitter', 'aperture', 'pwl',
      'spice', 'ltspice', 'ngspice', 'csv', 'npy', 'numpy', 'wav', 'coherent', 'adc', 'dac', 'serdes', 'bølgeform',
    ],
  },
  {
    id: 'fft',
    href: '/fft/main',
    group: 'electronics',
    titleKey: 'home.tool.fft.title',
    categoryKey: 'home.tool.fft.category',
    descKey: 'home.tool.fft.desc',
    icon: 'fft',
    accentLight: '#0284c7',
    accentDark: '#38bdf8',
    tagsKey: 'home.tool.fft.tags',
    aliases: ['spectrum', 'psd'],
    searchKeywords: [
      'fft', 'spectrum', 'analyzer', 'sndr', 'sinad', 'enob', 'sfdr', 'thd', 'snr', 'psd', 'welch', 'czt',
      'window', 'hann', 'blackman', 'adc', 'dac', 'spice', 'csv', 'npy', 'wav', 'matplotlib', 'tikz', 'spektrum',
    ],
  },
  {
    id: 'plotter',
    href: '/plotter/main',
    group: 'electronics',
    titleKey: 'home.tool.plotter.title',
    categoryKey: 'home.tool.plotter.category',
    descKey: 'home.tool.plotter.desc',
    icon: 'plotter',
    accentLight: '#059669',
    accentDark: '#34d399',
    tagsKey: 'home.tool.plotter.tags',
    aliases: ['plot', 'graph', 'wave', 'waveform', 'scope', 'vcd', 'matplotlib', 'cicwave'],
    searchKeywords: [
      'plot', 'plotter', 'graph', 'chart', 'matplotlib', 'matlab', 'figure', 'waveform', 'oscilloscope', 'scope',
      'spice', 'raw', 'csv', 'tsv', 'vcd', 'digital', 'eye', 'diagram', 'cursor', 'cursors', 'rise', 'fall',
      'delay', 'statistics', 'histogram', 'regression', 'fit', 'bode', 'dual-y', 'calculator', 'tikz', 'svg', 'pdf',
      'cicwave', 'bølgeform', 'graf', 'plott',
    ],
  },
  {
    id: 'inl',
    href: '/inl-dnl/main',
    group: 'electronics',
    titleKey: 'home.tool.inl.title',
    categoryKey: 'home.tool.inl.category',
    descKey: 'home.tool.inl.desc',
    icon: 'inl',
    accentLight: '#a21caf',
    accentDark: '#e879f9',
    tagsKey: 'home.tool.inl.tags',
    aliases: ['inl', 'dnl', 'linearity', 'staircase'],
    searchKeywords: [
      'inl', 'dnl', 'linearity', 'nonlinearity', 'dac', 'adc', 'staircase', 'ieee 1658', 'ieee 1241', 'lsb', 'monotonic',
      'bit weights', 'multimeter', 'hmc8012', 'differential', 'linearitet',
    ],
  },
  {
    id: 'resistor',
    href: '/resistor/main',
    group: 'electronics',
    titleKey: 'home.tool.resistor.title',
    categoryKey: 'home.tool.resistor.category',
    descKey: 'home.tool.resistor.desc',
    icon: 'resistor',
    accentLight: '#2563eb',
    accentDark: '#5aa2f0',
    tagsKey: 'home.tool.resistor.tags',
    aliases: ['resistors', 'ohm', 'smd'],
    searchKeywords: ['ohm', 'divider', 'shunt', 'tolerance', 'rss', 'tikz', 'e24', 'e96', 'motstand'],
  },
  {
    id: 'smith',
    href: '/smith-chart/main',
    group: 'electronics',
    titleKey: 'home.tool.smith.title',
    categoryKey: 'home.tool.smith.category',
    descKey: 'home.tool.smith.desc',
    icon: 'smith',
    accentLight: '#db2777',
    accentDark: '#e0679a',
    tagsKey: 'home.tool.smith.tags',
    aliases: ['smith', 'smithchart', 'rf'],
    searchKeywords: ['vswr', 'impedance', 'admittance', 'stub', 'matching', 'touchstone', 's1p', 'rf'],
  },
  {
    id: 'pcb',
    href: '/pcb-viewer/main',
    group: 'electronics',
    titleKey: 'home.tool.pcb.title',
    categoryKey: 'home.tool.pcb.category',
    descKey: 'home.tool.pcb.desc',
    icon: 'pcb',
    accentLight: '#65a30d',
    accentDark: '#9ccc3c',
    tagsKey: 'home.tool.pcb.tags',
    aliases: ['pcb', 'gerber', 'kicad'],
    searchKeywords: ['rs-274x', 'x2', 'drill', 'pcbdoc', 'fusion 360', 'bom', 'pick and place', 'dxf', 'nets'],
  },
  {
    id: 'emsim',
    href: '/em-sim/main',
    group: 'electronics',
    titleKey: 'home.tool.emsim.title',
    categoryKey: 'home.tool.emsim.category',
    descKey: 'home.tool.emsim.desc',
    icon: 'emsim',
    accentLight: '#0d9488',
    accentDark: '#2fb3a0',
    tagsKey: 'home.tool.emsim.tags',
    aliases: ['emsim', 'em', 'microstrip', 'stripline'],
    searchKeywords: ['microstrip', 'stripline', 'coplanar', 'differential', 'stackup', 'trace', 'fdtd', 'impedance'],
  },
  {
    id: 'serial',
    href: '/serial-monitor/main',
    group: 'electronics',
    titleKey: 'home.tool.serial.title',
    categoryKey: 'home.tool.serial.category',
    descKey: 'home.tool.serial.desc',
    icon: 'serial',
    accentLight: '#4f46e5',
    accentDark: '#818cf8',
    tagsKey: 'home.tool.serial.tags',
    aliases: ['serial', 'uart', 'com', 'tty', 'terminal', 'putty', 'teraterm'],
    searchKeywords: [
      'serial', 'monitor', 'uart', 'com port', 'web serial', 'baud', 'arduino', 'pico', 'esp32', 'terminal', 'putty',
      'tera term', 'coolterm', 'log', 'logger', 'csv', 'regex', 'macro', 'seriell', 'logging',
    ],
  },
  {
    id: 'bench',
    href: '/instruments/main',
    group: 'electronics',
    titleKey: 'home.tool.bench.title',
    categoryKey: 'home.tool.bench.category',
    descKey: 'home.tool.bench.desc',
    icon: 'bench',
    accentLight: '#0f766e',
    accentDark: '#2dd4bf',
    tagsKey: 'home.tool.bench.tags',
    aliases: ['bench', 'instruments', 'scpi', 'hmc8012', 'hmc8042', 'multimeter', 'dmm'],
    searchKeywords: [
      'instrument', 'control', 'bench', 'lab', 'scpi', 'multimeter', 'dmm', 'power supply', 'hmc8012', 'hmc8042',
      'rohde', 'hameg', 'web serial', 'usb', 'log', 'logger', 'csv', 'instrumentstyring', 'multimeter', 'logging',
    ],
  },

  // Math & Logic (4)
  {
    id: 'calculator',
    href: '/calculator/main',
    group: 'math',
    titleKey: 'home.tool.calculator.title',
    categoryKey: 'home.tool.calculator.category',
    descKey: 'home.tool.calculator.desc',
    icon: 'calculator',
    accentLight: '#0284c7',
    accentDark: '#38bdf8',
    tagsKey: 'home.tool.calculator.tags',
    aliases: ['calc', 'math'],
    searchKeywords: ['calc', 'math', 'units', 'dbm', 'complex', 'integral', 'derivative', 'formula', 'equation', 'kalkulator'],
  },
  {
    id: 'integral',
    href: '/integral/main',
    group: 'math',
    titleKey: 'home.tool.integral.title',
    categoryKey: 'home.tool.integral.category',
    descKey: 'home.tool.integral.desc',
    icon: 'integral',
    accentLight: '#4f46e5',
    accentDark: '#818cf8',
    tagsKey: 'home.tool.integral.tags',
    aliases: ['integrate', 'integration', 'integrals'],
    searchKeywords: ['integral', 'antiderivative', 'calculus', 'integration', 'ftc', 'u-sub', 'by parts', 'partial fractions', 'quadrature', 'kalkulus', 'integrasjon'],
  },
  {
    id: 'derivative',
    href: '/derivative/main',
    group: 'math',
    titleKey: 'home.tool.derivative.title',
    categoryKey: 'home.tool.derivative.category',
    descKey: 'home.tool.derivative.desc',
    icon: 'derivative',
    accentLight: '#ea580c',
    accentDark: '#fb923c',
    tagsKey: 'home.tool.derivative.tags',
    aliases: ['differentiate', 'diff', 'derivatives'],
    searchKeywords: ['derivative', 'differentiate', 'differentiation', 'calculus', 'chain rule', 'product rule', 'quotient rule', 'tangent', 'slope', 'derivasjon', 'derivert', 'kalkulus'],
  },
  {
    id: 'boolean',
    href: '/boolean/main',
    group: 'math',
    titleKey: 'home.tool.boolean.title',
    categoryKey: 'home.tool.boolean.category',
    descKey: 'home.tool.boolean.desc',
    icon: 'boolean',
    accentLight: '#0d9488',
    accentDark: '#2dd4bf',
    tagsKey: 'home.tool.boolean.tags',
    aliases: ['bool', 'logic', 'kmap', 'karnaugh'],
    searchKeywords: ['boolean', 'logic', 'gate', 'truth table', 'kmap', 'karnaugh', 'quine', 'mccluskey', 'wavedrom', 'timing', 'dff', 'nand', 'nor', 'xor', 'de morgan', 'tikz', 'circuit', 'boolsk', 'logikk'],
  },

  // Documents & Media (4)
  {
    id: 'pdf',
    href: '/pdf/main',
    group: 'media',
    titleKey: 'home.tool.pdf.title',
    categoryKey: 'home.tool.pdf.category',
    descKey: 'home.tool.pdf.desc',
    icon: 'pdf',
    accentLight: '#dc2626',
    accentDark: '#ef6a50',
    subTools: ALL_PDF_TOOLS,
    wide: true,
    aliases: ['pdfs', 'pdf-tools'],
    searchKeywords: ['merge', 'split', 'compress', 'ocr', 'sign', 'redact', 'watermark', 'pdfa', 'metadata', 'forms'],
  },
  {
    id: 'viewer3d',
    href: '/3d-viewer/main',
    group: 'media',
    titleKey: 'home.tool.viewer3d.title',
    categoryKey: 'home.tool.viewer3d.category',
    descKey: 'home.tool.viewer3d.desc',
    icon: 'viewer3d',
    accentLight: '#ea580c',
    accentDark: '#f08c3c',
    tagsKey: 'home.tool.viewer3d.tags',
    aliases: ['3d', 'viewer3d', 'cad', 'stl', 'step'],
    searchKeywords: ['cad', 'mesh', 'ply', 'glb', 'model', '3d'],
  },
  {
    id: 'paint',
    href: '/paint/main',
    group: 'media',
    titleKey: 'home.tool.paint.title',
    categoryKey: 'home.tool.paint.category',
    descKey: 'home.tool.paint.desc',
    icon: 'paint',
    accentLight: '#2563eb',
    accentDark: '#60a5fa',
    tagsKey: 'home.tool.paint.tags',
    aliases: ['image', 'image-editor', 'draw'],
    searchKeywords: ['raster', 'photo', 'draw', 'brush', 'layers', 'tabs', 'crop', 'resize', 'rotate', 'black white', 'grayscale', 'colorpicker', 'editor', 'image', 'tegne', 'bilde', 'bilderedigering'],
  },
  {
    id: 'base64',
    href: '/base64-image/main',
    group: 'media',
    titleKey: 'home.tool.base64.title',
    categoryKey: 'home.tool.base64.category',
    descKey: 'home.tool.base64.desc',
    icon: 'base64',
    accentLight: '#16a34a',
    accentDark: '#3dbb78',
    tagsKey: 'home.tool.base64.tags',
    aliases: ['base64', 'b64', 'data-url'],
    searchKeywords: ['encode', 'decode', 'image', 'inline', 'markdown'],
  },

  // Code & Utilities (14)
  {
    id: 'python',
    // Its own origin since PM4 (docs/python/move.md); /python/main here says so and forwards there.
    href: 'https://python.yotasage.com/python/main',
    group: 'utilities',
    titleKey: 'home.tool.python.title',
    categoryKey: 'home.tool.python.category',
    descKey: 'home.tool.python.desc',
    icon: 'python',
    accentLight: '#2563eb',
    accentDark: '#60a5fa',
    hardNavigation: true,
    tagsKey: 'home.tool.python.tags',
    aliases: ['py', 'pyodide', 'repl'],
    searchKeywords: [
      'python', 'pyodide', 'wasm', 'repl', 'monaco', 'numpy', 'scipy', 'pandas', 'sympy', 'matplotlib', 'pillow', 'code', 'script', 'playground', 'lekeplass',
    ],
  },
  {
    id: 'scratchpad',
    href: '/scratchpad/main',
    group: 'utilities',
    titleKey: 'home.tool.notepad.title',
    categoryKey: 'home.tool.notepad.category',
    descKey: 'home.tool.notepad.desc',
    icon: 'notepad',
    accentLight: '#059669',
    accentDark: '#34d399',
    tagsKey: 'home.tool.notepad.tags',
    aliases: ['notepad', 'notes', 'editor'],
    searchKeywords: ['scratchpad', 'editor', 'monaco', 'diff', 'compare', 'regex', 'notes', 'csv', 'tex', 'latex', 'code', 'count', 'replace', 'teksteditor', 'notatblokk'],
  },
  {
    id: 'regex',
    href: '/regex/main',
    group: 'utilities',
    titleKey: 'home.tool.regex.title',
    categoryKey: 'home.tool.regex.category',
    descKey: 'home.tool.regex.desc',
    icon: 'regex',
    accentLight: '#be123c',
    accentDark: '#fb7185',
    tagsKey: 'home.tool.regex.tags',
    aliases: ['regexp', 're'],
    searchKeywords: [
      'regex', 'regexp', 'regular expression', 'regex101', 'pattern', 'match', 'extract', 'replace', 'substitute',
      'capture', 'group', 'lookahead', 'lookbehind', 'pcre', 'pcre2', 're2', 'python', 'javascript', 'delimiter',
      'flags', 'regulære uttrykk', 'mønster', 'uttrekk',
    ],
  },
  {
    id: 'hash',
    href: '/hash/main',
    group: 'utilities',
    titleKey: 'home.tool.hash.title',
    categoryKey: 'home.tool.hash.category',
    descKey: 'home.tool.hash.desc',
    icon: 'hash',
    accentLight: '#0369a1',
    accentDark: '#38bdf8',
    tagsKey: 'home.tool.hash.tags',
    aliases: ['sha256', 'md5', 'checksum', 'crc', 'crc16', 'crc32'],
    searchKeywords: [
      'hash', 'md5', 'sha', 'sha1', 'sha256', 'sha512', 'sha3', 'blake2', 'ripemd', 'crc', 'crc8', 'crc16', 'crc24',
      'crc32', 'crc32c', 'crc64', 'modbus', 'ccitt', 'xmodem', 'castagnoli', 'polynomial', 'polynom', 'lookup table',
      'adler32', 'hmac', 'checksum', 'digest', 'verify', 'compare', 'kontrollsum', 'verifiser',
    ],
  },
  {
    id: 'base',
    href: '/base-converter/main',
    group: 'utilities',
    titleKey: 'home.tool.base.title',
    categoryKey: 'home.tool.base.category',
    descKey: 'home.tool.base.desc',
    icon: 'base',
    accentLight: '#0284c7',
    accentDark: '#38bdf8',
    tagsKey: 'home.tool.base.tags',
    aliases: ['base', 'radix', 'hex', 'binary'],
    searchKeywords: [
      'base', 'radix', 'binary', 'base2', 'octal', 'base8', 'decimal', 'base10', 'hex', 'hexadecimal', 'base16',
      'base32', 'base36', 'base58', 'base62', 'base64', 'duodecimal', 'ternary', 'bits', 'twos complement', 'bigint',
      'tallsystem', 'binær', 'heksadesimal', 'oktal',
    ],
  },
  {
    id: 'numformat',
    href: '/number-formats/main',
    group: 'utilities',
    titleKey: 'home.tool.numformat.title',
    categoryKey: 'home.tool.numformat.category',
    descKey: 'home.tool.numformat.desc',
    icon: 'numformat',
    accentLight: '#6d28d9',
    accentDark: '#a78bfa',
    tagsKey: 'home.tool.numformat.tags',
    aliases: ['ieee754', 'float', 'fixed-point', 'qformat', 'fp32', 'fp16', 'bf16'],
    searchKeywords: [
      'ieee754', 'ieee-754', 'ieee 754', 'float', 'floating point', 'double', 'fp64', 'fp32', 'fp16', 'bf16',
      'bfloat16', 'fp8', 'e4m3', 'e5m2', 'mantissa', 'exponent', 'subnormal', 'denormal', 'nan', 'ulp',
      'fixed-point', 'fixed point', 'q-format', 'qformat', 'q15', 'q1.15', 'q0.15', 'q31', 'q15.16', 'qm.n',
      'quantization', 'dsp', 'flyttall', 'fastpunkt', 'mantisse',
    ],
  },
  {
    id: 'chmod',
    href: '/chmod/main',
    group: 'utilities',
    titleKey: 'home.tool.chmod.title',
    categoryKey: 'home.tool.chmod.category',
    descKey: 'home.tool.chmod.desc',
    icon: 'chmod',
    accentLight: '#4338ca',
    accentDark: '#818cf8',
    tagsKey: 'home.tool.chmod.tags',
    aliases: ['permissions', 'unix'],
    searchKeywords: [
      'chmod', 'permissions', 'unix', 'linux', 'octal', 'symbolic', 'rwx', '755', '644', '600', '777', 'owner',
      'group', 'others', 'setuid', 'setgid', 'sticky', 'rettigheter', 'tilgang',
    ],
  },
  {
    id: 'color',
    href: '/color/main',
    group: 'utilities',
    titleKey: 'home.tool.color.title',
    categoryKey: 'home.tool.color.category',
    descKey: 'home.tool.color.desc',
    icon: 'color',
    accentLight: '#db2777',
    accentDark: '#f472b6',
    tagsKey: 'home.tool.color.tags',
    aliases: ['colour', 'colors', 'picker', 'palette'],
    searchKeywords: [
      'color', 'colour', 'picker', 'converter', 'hex', 'rgb', 'rgba', 'hsl', 'hsv', 'hsb', 'hwb', 'cmyk', 'oklch',
      'oklab', 'lab', 'lch', 'xyz', 'wheel', 'eyedropper', 'image', 'palette', 'harmony', 'wcag', 'apca', 'contrast',
      'colorblind', 'swatch', 'farge', 'fargevelger', 'palett',
    ],
  },
  {
    id: 'qrcode',
    href: '/qrcode/main',
    group: 'utilities',
    titleKey: 'home.tool.qrcode.title',
    categoryKey: 'home.tool.qrcode.category',
    descKey: 'home.tool.qrcode.desc',
    icon: 'qrcode',
    accentLight: '#ca8a04',
    accentDark: '#e8b23a',
    tagsKey: 'home.tool.qrcode.tags',
    aliases: ['qr', 'qr-code', 'qrgen'],
    searchKeywords: ['qr', 'barcode', 'error correction', 'encoding'],
  },
  {
    id: 'qrreader',
    href: '/qr-reader/main',
    group: 'utilities',
    titleKey: 'home.tool.qrreader.title',
    categoryKey: 'home.tool.qrreader.category',
    descKey: 'home.tool.qrreader.desc',
    icon: 'qrreader',
    accentLight: '#0d9488',
    accentDark: '#2ec5a6',
    tagsKey: 'home.tool.qrreader.tags',
    aliases: ['qrreader', 'qr-scanner', 'scan'],
    searchKeywords: ['scan', 'scanner', 'totp', 'otp', 'vcard', 'calendar', 'decode'],
  },
  {
    id: 'timedate',
    href: '/time-date/main',
    group: 'utilities',
    titleKey: 'home.tool.timedate.title',
    categoryKey: 'home.tool.timedate.category',
    descKey: 'home.tool.timedate.desc',
    icon: 'timedate',
    accentLight: '#0f766e',
    accentDark: '#2dd4bf',
    tagsKey: 'home.tool.timedate.tags',
    aliases: ['time', 'date', 'calendar', 'clock', 'week'],
    searchKeywords: [
      'time', 'date', 'clock', 'calendar', 'week', 'week number', 'iso', 'iso8601', 'month', 'year', 'today',
      'kalender', 'tid', 'dato', 'uke', 'ukenummer', 'klokke',
    ],
  },
  {
    id: 'timestamp',
    href: '/timestamp/main',
    group: 'utilities',
    titleKey: 'home.tool.timestamp.title',
    categoryKey: 'home.tool.timestamp.category',
    descKey: 'home.tool.timestamp.desc',
    icon: 'timestamp',
    accentLight: '#0e7490',
    accentDark: '#22d3ee',
    tagsKey: 'home.tool.timestamp.tags',
    aliases: ['epoch', 'unix-time'],
    searchKeywords: [
      'timestamp', 'epoch', 'unix', 'posix', 'milliseconds', 'microseconds', 'nanoseconds', 'iso8601', 'rfc3339',
      'rfc2822', 'timezone', 'iana', 'utc', 'y2038', 'filetime', 'cocoa', 'uuidv7', 'objectid', 'duration', 'batch',
      'tidsstempel', 'epoke', 'tidssone',
    ],
  },
  {
    id: 'textcase',
    href: '/text-case/main',
    group: 'utilities',
    titleKey: 'home.tool.textcase.title',
    categoryKey: 'home.tool.textcase.category',
    descKey: 'home.tool.textcase.desc',
    icon: 'textcase',
    accentLight: '#7c3aed',
    accentDark: '#a585ff',
    tagsKey: 'home.tool.textcase.tags',
    aliases: ['textcase', 'case', 'camelcase'],
    searchKeywords: ['pascal', 'slug', 'word count', 'character count', 'string'],
  },
  {
    id: 'lorem',
    href: '/lorem-ipsum/main',
    group: 'utilities',
    titleKey: 'home.tool.lorem.title',
    categoryKey: 'home.tool.lorem.category',
    descKey: 'home.tool.lorem.desc',
    icon: 'lorem',
    accentLight: '#b45309',
    accentDark: '#f59e0b',
    tagsKey: 'home.tool.lorem.tags',
    aliases: ['lorem', 'ipsum'],
    searchKeywords: [
      'lorem', 'ipsum', 'placeholder', 'dummy', 'filler', 'text', 'words', 'paragraphs', 'sentences', 'cicero',
      'latin', 'html', 'markdown', 'json', 'latex', 'plassholdertekst', 'fylltekst', 'avsnitt', 'ord',
    ],
  },
];

export const SITE_TOOL_BY_ID: ReadonlyMap<string, SiteTool> = new Map(
  SITE_TOOLS.map((tool) => [tool.id, tool]),
);

export const VALID_TOOL_IDS: ReadonlySet<string> = new Set(SITE_TOOLS.map((t) => t.id));

export function getPdfSubToolTitle(
  sub: PdfTool,
  t: (key: TranslationKey) => string,
): string {
  const key = `pdf.tool.${sub.id}.title` as TranslationKey;
  const translated = t(key);
  return translated === key ? sub.title : translated;
}

export function getPdfSubToolDesc(
  sub: PdfTool,
  t: (key: TranslationKey) => string,
): string {
  const key = `pdf.tool.${sub.id}.desc` as TranslationKey;
  const translated = t(key);
  return translated === key ? sub.description : translated;
}

export function matchesPdfSubTool(
  sub: PdfTool,
  q: string,
  t: (key: TranslationKey) => string,
): boolean {
  const lower = q.toLowerCase();
  return (
    getPdfSubToolTitle(sub, t).toLowerCase().includes(lower) ||
    getPdfSubToolDesc(sub, t).toLowerCase().includes(lower) ||
    sub.title.toLowerCase().includes(lower) ||
    sub.description.toLowerCase().includes(lower) ||
    sub.id.toLowerCase().includes(lower)
  );
}

/** A tool's path on its origin: its href without an origin (the Python playground has its own, PM4). */
export function toolPath(href: string): string {
  return href.replace(/^https:\/\/[^/]+/, '');
}

/** Resolve any tool route (e.g. `/calculator/main`, `/pdf/merge`) back to its parent SiteTool. */
export function findToolByPath(pathname: string): SiteTool | null {
  const clean = pathname.split(/[?#]/)[0].replace(/\/+$/, '') || '/';
  if (clean === '/') return null;
  for (const tool of SITE_TOOLS) {
    const path = toolPath(tool.href);
    if (clean === path) return tool;
    const prefix = path.replace(/\/main$/, '');
    if (prefix && (clean === prefix || clean.startsWith(`${prefix}/`))) {
      return tool;
    }
  }
  return null;
}

export interface CatalogSearchHit {
  kind: 'tool' | 'pdf';
  id: string;
  href: string;
  title: string;
  subtitle: string;
  category: string;
  accentLight: string;
  accentDark: string;
  toolIcon?: HomeIconName;
  pdfIcon?: PdfTool['icon'];
  hardNavigation?: boolean;
  score: number;
}

export function searchCatalog(
  rawQuery: string,
  t: (key: TranslationKey) => string,
): CatalogSearchHit[] {
  const q = rawQuery.trim().toLowerCase();
  const hits: CatalogSearchHit[] = [];

  for (const tool of SITE_TOOLS) {
    const title = t(tool.titleKey);
    const category = t(tool.categoryKey);
    const desc = t(tool.descKey);
    const tags = tool.tagsKey ? t(tool.tagsKey).split('|') : [];
    const titleLower = title.toLowerCase();

    if (!q) {
      hits.push({
        kind: 'tool',
        id: tool.id,
        href: tool.href,
        title,
        subtitle: desc,
        category,
        accentLight: tool.accentLight,
        accentDark: tool.accentDark,
        toolIcon: tool.icon,
        hardNavigation: tool.hardNavigation,
        score: 50,
      });
      continue;
    }

    let score = 0;
    const slug = toolPath(tool.href).replace(/^\//, '').replace(/\/main$/, '').toLowerCase();
    if (titleLower === q || tool.id === q || slug === q) score = 100;
    else if (titleLower.startsWith(q) || slug.startsWith(q)) score = 88;
    else if (titleLower.includes(q)) score = 76;
    else if (tool.aliases?.some((a) => a.toLowerCase() === q)) score = 82;
    else if (tool.aliases?.some((a) => a.toLowerCase().includes(q))) score = 68;
    else if (tool.searchKeywords?.some((k) => k.toLowerCase() === q)) score = 72;
    else if (tool.searchKeywords?.some((k) => k.toLowerCase().includes(q))) score = 60;
    else if (tags.some((tag) => tag.toLowerCase().includes(q))) score = 55;
    else if (category.toLowerCase().includes(q)) score = 52;
    else if (desc.toLowerCase().includes(q)) score = 40;

    if (score > 0) {
      hits.push({
        kind: 'tool',
        id: tool.id,
        href: tool.href,
        title,
        subtitle: desc,
        category,
        accentLight: tool.accentLight,
        accentDark: tool.accentDark,
        toolIcon: tool.icon,
        hardNavigation: tool.hardNavigation,
        score,
      });
    }
  }

  if (q) {
    const pdfCat = t('home.tool.pdf.title');
    for (const sub of ALL_PDF_TOOLS) {
      const title = getPdfSubToolTitle(sub, t);
      const desc = getPdfSubToolDesc(sub, t);
      const titleLower = title.toLowerCase();
      const rawTitleLower = sub.title.toLowerCase();
      let score = 0;
      if (titleLower === q || sub.id === q || rawTitleLower === q) score = 95;
      else if (titleLower.startsWith(q) || rawTitleLower.startsWith(q)) score = 82;
      else if (titleLower.includes(q) || rawTitleLower.includes(q) || `pdf ${titleLower}`.includes(q)) score = 70;
      else if (sub.id.includes(q)) score = 62;
      else if (desc.toLowerCase().includes(q) || sub.description.toLowerCase().includes(q)) score = 45;

      if (score > 0) {
        hits.push({
          kind: 'pdf',
          id: `pdf:${sub.id}`,
          href: sub.href,
          title,
          subtitle: desc,
          category: pdfCat,
          accentLight: sub.color,
          accentDark: sub.color,
          pdfIcon: sub.icon,
          score,
        });
      }
    }
  }

  hits.sort((a, b) => b.score - a.score || a.title.localeCompare(b.title));
  return hits;
}

export interface RouteSuggestion {
  href: string;
  title: string;
  subtitle: string;
  reason: 'missing-main' | 'alias' | 'pdf-subtool' | 'fuzzy';
  hardNavigation?: boolean;
  accentLight: string;
  accentDark: string;
}

/** Suggest likely valid routes when a visitor hits a 404 (e.g. `/calculator` → `/calculator/main`). */
export function suggestRouteMatches(
  rawPathname: string,
  t: (key: TranslationKey) => string,
): RouteSuggestion[] {
  const clean = rawPathname
    .split(/[?#]/)[0]
    .trim()
    .toLowerCase()
    .replace(/^\/+|\/+$/g, '');

  if (!clean) return [];

  const segments = clean.split('/').filter(Boolean);
  const first = segments[0] ?? '';
  const last = segments[segments.length - 1] ?? '';
  const seen = new Set<string>();
  const out: RouteSuggestion[] = [];

  const addTool = (tool: SiteTool, reason: RouteSuggestion['reason']) => {
    if (seen.has(tool.href)) return;
    seen.add(tool.href);
    out.push({
      href: tool.href,
      title: t(tool.titleKey),
      subtitle: t(tool.descKey),
      reason,
      hardNavigation: tool.hardNavigation,
      accentLight: tool.accentLight,
      accentDark: tool.accentDark,
    });
  };

  // 1. Exact missing `/main` (e.g. `/calculator`, `/smith-chart/`, `/em-sim/anything`)
  for (const tool of SITE_TOOLS) {
    const slug = toolPath(tool.href).replace(/^\//, '').replace(/\/main$/, '').toLowerCase();
    if (clean === slug || first === slug) {
      addTool(tool, 'missing-main');
    }
  }

  // 2. Exact PDF subtool match without `/pdf/` prefix or with trailing junk (e.g. `/merge`, `/pdf/merge/main`)
  for (const sub of ALL_PDF_TOOLS) {
    const subSlug = sub.href.replace(/^\/pdf\//, '').toLowerCase();
    if (clean === subSlug || last === subSlug || (first === 'pdf' && segments[1] === subSlug)) {
      if (!seen.has(sub.href)) {
        seen.add(sub.href);
        out.push({
          href: sub.href,
          title: getPdfSubToolTitle(sub, t),
          subtitle: getPdfSubToolDesc(sub, t),
          reason: 'pdf-subtool',
          accentLight: sub.color,
          accentDark: sub.color,
        });
      }
    }
  }

  // 3. Tool alias match (e.g. `/calc`, `/smith`, `/qr`, `/3d`, `/notepad`)
  for (const tool of SITE_TOOLS) {
    if (
      tool.id.toLowerCase() === clean ||
      tool.id.toLowerCase() === first ||
      tool.aliases?.some((a) => a.toLowerCase() === clean || a.toLowerCase() === first)
    ) {
      addTool(tool, 'alias');
    }
  }

  // 4. Token / keyword fuzzy fallback
  if (out.length < 4) {
    const tokens = clean.split(/[-_/\s]+/).filter((tok) => tok.length >= 2);
    for (const token of tokens) {
      for (const hit of searchCatalog(token, t)) {
        if (seen.has(hit.href)) continue;
        seen.add(hit.href);
        out.push({
          href: hit.href,
          title: hit.title,
          subtitle: hit.subtitle,
          reason: 'fuzzy',
          hardNavigation: hit.hardNavigation,
          accentLight: hit.accentLight,
          accentDark: hit.accentDark,
        });
        if (out.length >= 5) break;
      }
      if (out.length >= 5) break;
    }
  }

  return out.slice(0, 5);
}
