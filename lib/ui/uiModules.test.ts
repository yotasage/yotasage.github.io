import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

import {
  getI18nRevision,
  hasTranslationKey,
  registerI18nModules,
  translate,
} from './i18nCore';
import {
  applyBackupPayload,
  buildBackupPayload,
  classifyStorageKey,
  clearAllStorage,
  clearStorageKeys,
  formatByteSize,
  inspectStorage,
  parseBackupPayload,
  StorageLike,
} from './storageManager';
import {
  ALL_PDF_TOOLS,
  CATEGORY_GROUPS,
  findToolByPath,
  POPULAR_PDF_TOOL_IDS,
  searchCatalog,
  SITE_TOOLS,
  suggestRouteMatches,
} from './toolCatalog';
import {
  MAX_RECENT_TOOLS,
  parseToolIdList,
  pushRecentToolId,
  togglePinnedToolId,
} from './toolPrefs';
import type { TranslationKey } from './translations';

function createMemoryStorage(initial: Record<string, string> = {}): StorageLike {
  const map = new Map<string, string>(Object.entries(initial));
  return {
    get length() {
      return map.size;
    },
    key(index: number) {
      return [...map.keys()][index] ?? null;
    },
    getItem(k: string) {
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      map.set(k, v);
    },
    removeItem(k: string) {
      map.delete(k);
    },
  };
}

const tEn = (key: TranslationKey) => translate('en', key);
const tNb = (key: TranslationKey) => translate('nb', key);

test('toolCatalog: 33 tools partitioned cleanly into 4 balanced categories', () => {
  assert.equal(SITE_TOOLS.length, 33);
  assert.equal(CATEGORY_GROUPS.length, 4);

  const counts = { electronics: 0, math: 0, media: 0, utilities: 0 };
  const ids = new Set<string>();
  const hrefs = new Set<string>();
  for (const tool of SITE_TOOLS) {
    counts[tool.group] += 1;
    assert.equal(ids.has(tool.id), false, `duplicate id ${tool.id}`);
    assert.equal(hrefs.has(tool.href), false, `duplicate href ${tool.href}`);
    ids.add(tool.id);
    hrefs.add(tool.href);
  }
  assert.deepEqual(counts, { electronics: 11, math: 4, media: 4, utilities: 14 });

  const allPdfIds = new Set(ALL_PDF_TOOLS.map((p) => p.id));
  assert.equal(POPULAR_PDF_TOOL_IDS.length, 10);
  for (const id of POPULAR_PDF_TOOL_IDS) {
    assert.equal(allPdfIds.has(id), true, `popular PDF tool ${id} missing`);
  }
});

test('toolCatalog: findToolByPath resolves tool and PDF sub-tool routes', () => {
  assert.equal(findToolByPath('/'), null);
  assert.equal(findToolByPath('/calculator/main')?.id, 'calculator');
  assert.equal(findToolByPath('/calculator/main?expr=1+1')?.id, 'calculator');
  assert.equal(findToolByPath('/pdf/merge')?.id, 'pdf');
  assert.equal(findToolByPath('/em-sim/main/')?.id, 'emsim');
  assert.equal(findToolByPath('/python/main')?.id, 'python');
  assert.equal(findToolByPath('/unknown/route'), null);
});

test('toolCatalog: searchCatalog ranks tools, PDF sub-tools, and Norwegian keywords', () => {
  const smithHits = searchCatalog('smith', tEn);
  assert.equal(smithHits[0]?.id, 'smith');

  const mergeHits = searchCatalog('merge', tEn);
  assert.equal(mergeHits.some((h) => h.kind === 'pdf' && h.href === '/pdf/merge'), true);

  const nbHits = searchCatalog('motstand', tNb);
  assert.equal(nbHits.some((h) => h.id === 'resistor'), true);

  const nfHits = searchCatalog('ieee754', tEn);
  assert.equal(nfHits[0]?.id, 'numformat');

  const crcHits = searchCatalog('modbus', tEn);
  assert.equal(crcHits.some((h) => h.id === 'hash'), true);
});

test('toolCatalog: suggestRouteMatches recovers missing /main, aliases, and PDF sub-tools', () => {
  const calc = suggestRouteMatches('/calculator', tEn);
  assert.equal(calc[0]?.href, '/calculator/main');
  assert.equal(calc[0]?.reason, 'missing-main');

  const smith = suggestRouteMatches('/smith', tEn);
  assert.equal(smith[0]?.href, '/smith-chart/main');
  assert.equal(smith[0]?.reason, 'alias');

  const merge = suggestRouteMatches('/merge', tEn);
  assert.equal(merge[0]?.href, '/pdf/merge');
  assert.equal(merge[0]?.reason, 'pdf-subtool');

  const compress = suggestRouteMatches('/pdf/compress/', tEn);
  assert.equal(compress.some((m) => m.href === '/pdf/compress'), true);

  const none = suggestRouteMatches('/totally-unknown-zzzz', tEn);
  assert.equal(none.length, 0);

  // The Python playground lives at its own origin (docs/python/move.md PM4).
  const py = suggestRouteMatches('/python', tEn);
  assert.equal(py[0]?.href, 'https://python.yotasage.com/python/main');
  assert.equal(py[0]?.reason, 'missing-main');
  assert.equal(searchCatalog('python', tEn)[0]?.href, 'https://python.yotasage.com/python/main');
});

test('toolPrefs: parseToolIdList, togglePinnedToolId, and pushRecentToolId behave safely', () => {
  assert.deepEqual(parseToolIdList(null), []);
  assert.deepEqual(parseToolIdList('not-json'), []);
  assert.deepEqual(
    parseToolIdList(JSON.stringify(['calculator', 'invalid-id', 'calculator', 'smith', 42])),
    ['calculator', 'smith'],
  );

  const pinned1 = togglePinnedToolId([], 'smith');
  assert.deepEqual(pinned1, ['smith']);
  const pinned2 = togglePinnedToolId(pinned1, 'calculator');
  assert.deepEqual(pinned2, ['calculator', 'smith']);
  const unpinned = togglePinnedToolId(pinned2, 'smith');
  assert.deepEqual(unpinned, ['calculator']);

  let recent: string[] = [];
  for (const id of ['calculator', 'smith', 'fft', 'pcb', 'pdf', 'regex', 'hash']) {
    recent = pushRecentToolId(recent, id);
  }
  assert.equal(recent.length, MAX_RECENT_TOOLS);
  assert.equal(recent[0], 'hash');
  assert.equal(recent.includes('calculator'), false);

  const bumped = pushRecentToolId(recent, 'fft');
  assert.equal(bumped[0], 'fft');
  assert.equal(bumped.length, MAX_RECENT_TOOLS);
});

test('storageManager: inspectStorage groups keys, formats bytes, and handles backup/restore', () => {
  const storage = createMemoryStorage({
    'site.theme': 'dark',
    'site.locale': 'nb',
    'calc.history': '["1+1"]',
    'smith.network': '{"nodes":[]}',
    'custom_misc': 'abc',
  });

  assert.equal(classifyStorageKey('site.theme').groupId, 'site');
  assert.equal(classifyStorageKey('calc.history').groupId, 'calculator');
  assert.equal(classifyStorageKey('custom_misc').groupId, 'other');

  const overview = inspectStorage(storage);
  assert.equal(overview.totalKeys, 5);
  assert.ok(overview.totalBytes > 0);
  assert.equal(overview.groups[0]?.groupId, 'site');
  assert.equal(overview.groups[overview.groups.length - 1]?.groupId, 'other');

  assert.equal(formatByteSize(512), '512 B');
  assert.equal(formatByteSize(2048), '2.0 KB');
  assert.equal(formatByteSize(15 * 1024), '15 KB');
  assert.equal(formatByteSize(2 * 1024 * 1024), '2.00 MB');

  const backup = buildBackupPayload(storage, '2026-11-27T00:00:00.000Z');
  const parsed = parseBackupPayload(JSON.stringify(backup));
  assert.equal(parsed.ok, true);
  if (parsed.ok) {
    assert.equal(parsed.count, 5);
    const target = createMemoryStorage({ 'old.key': 'keep' });
    const merged = applyBackupPayload(target, parsed.payload, 'merge');
    assert.equal(merged.written, 5);
    assert.equal(merged.removed, 0);
    assert.equal(target.getItem('old.key'), 'keep');
    assert.equal(target.getItem('site.theme'), 'dark');

    const replaced = applyBackupPayload(target, parsed.payload, 'replace');
    assert.equal(replaced.removed, 6);
    assert.equal(target.getItem('old.key'), null);
  }

  // Validation error cases
  assert.equal(parseBackupPayload('{bad').ok, false);
  assert.equal(parseBackupPayload('{"version":2,"entries":{}}').ok, false);
  assert.equal(parseBackupPayload('{"version":1,"entries":{"a":123}}').ok, false);

  const removedGroup = clearStorageKeys(storage, ['site.theme', 'site.locale']);
  assert.equal(removedGroup, 2);
  assert.equal(storage.length, 3);

  const removedAll = clearAllStorage(storage);
  assert.equal(removedAll, 3);
  assert.equal(storage.length, 0);
});

test('i18nCore: core strings work without full bundle and every i18n module is registered', () => {
  assert.equal(hasTranslationKey('common.tools'), true);
  assert.equal(hasTranslationKey('home.title'), true);
  assert.equal(hasTranslationKey('pdf.tool.merge.title'), true);

  const revBefore = getI18nRevision();
  registerI18nModules([
    {
      en: { '__test.synthetic': 'Hello {name}' },
      nb: { '__test.synthetic': 'Hei {name}' },
    },
  ]);
  assert.ok(getI18nRevision() > revBefore);
  assert.equal(translate('en', '__test.synthetic' as TranslationKey, { name: 'World' }), 'Hello World');
  assert.equal(translate('nb', '__test.synthetic' as TranslationKey, { name: 'Verden' }), 'Hei Verden');

  // Verify every lib/ui/i18n/*.ts file is referenced in i18nCore.ts or i18nRegister/*.ts
  const root = process.cwd();
  const i18nDir = path.join(root, 'lib', 'ui', 'i18n');
  const regDir = path.join(root, 'lib', 'ui', 'i18nRegister');
  const allModules = fs
    .readdirSync(i18nDir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => f.slice(0, -3));

  const coreSrc = fs.readFileSync(path.join(root, 'lib', 'ui', 'i18nCore.ts'), 'utf8');
  const regSrc = fs
    .readdirSync(regDir)
    .filter((f) => f.endsWith('.ts'))
    .map((f) => fs.readFileSync(path.join(regDir, f), 'utf8'))
    .join('\n');

  const combined = `${coreSrc}\n${regSrc}`;
  const missing = allModules.filter((m) => !combined.includes(`/i18n/${m}'`));
  assert.deepEqual(missing, [], `Unregistered i18n modules: ${missing.join(', ')}`);
});
