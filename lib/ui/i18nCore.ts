import { en as commonEn, nb as commonNb } from './i18n/common';
import { en as homeEn, nb as homeNb } from './i18n/home';
import { en as pdfToolsEn, nb as pdfToolsNb } from './i18n/pdfTools';
import type { Locale, TranslationKey } from './translations';

export type { Locale, TranslationKey } from './translations';

export const LOCALES: readonly Locale[] = ['en', 'nb'] as const;

export type TranslationVars = Record<string, string | number>;

export interface I18nDictModule {
  readonly en: Record<string, string>;
  readonly nb: Record<string, string>;
}

const dictEn: Record<string, string> = {
  ...commonEn,
  ...homeEn,
  ...pdfToolsEn,
};

const dictNb: Record<string, string> = {
  ...commonNb,
  ...homeNb,
  ...pdfToolsNb,
};

const registeredRefs = new WeakSet<object>([commonEn, homeEn, pdfToolsEn]);
const listeners = new Set<() => void>();
let revision = 0;

function notifyListeners(): void {
  revision += 1;
  for (const fn of listeners) {
    fn();
  }
}

export function registerI18n(
  enPart: Record<string, string>,
  nbPart: Record<string, string>,
): void {
  if (registeredRefs.has(enPart)) return;
  registeredRefs.add(enPart);
  Object.assign(dictEn, enPart);
  Object.assign(dictNb, nbPart);
  notifyListeners();
}

export function registerI18nModules(mods: readonly I18nDictModule[]): void {
  let changed = false;
  for (const mod of mods) {
    if (registeredRefs.has(mod.en)) continue;
    registeredRefs.add(mod.en);
    Object.assign(dictEn, mod.en);
    Object.assign(dictNb, mod.nb);
    changed = true;
  }
  if (changed) notifyListeners();
}

export function getI18nRevision(): number {
  return revision;
}

export function subscribeI18n(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function hasTranslationKey(key: string): key is TranslationKey {
  return Object.prototype.hasOwnProperty.call(dictEn, key);
}

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) =>
    Object.prototype.hasOwnProperty.call(vars, name) ? String(vars[name]) : match,
  );
}

export function translate(
  locale: Locale,
  key: TranslationKey | (string & {}),
  vars?: TranslationVars,
): string {
  const activeDict = locale === 'nb' ? dictNb : dictEn;
  const raw = activeDict[key] ?? dictEn[key] ?? key;
  return interpolate(raw, vars);
}
