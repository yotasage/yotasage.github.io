// Only the site's shell words (`common`: header, footer, theme, 404, …) are part of every page's first load. Every
// other part is registered by the module that uses it, through lib/ui/i18nRegister/ (the tool catalog's `home` and
// `pdfTools` by lib/ui/toolCatalog.ts, the dialogs' by the dialogs, a tool's by its page) (P5b).
import { en as commonEn, nb as commonNb } from './i18n/common';
import type { Locale, TranslationKey } from './translations';

export type { Locale, TranslationKey } from './translations';

export const LOCALES: readonly Locale[] = ['en', 'nb'] as const;

export type TranslationVars = Record<string, string | number>;

export interface I18nDictModule {
  readonly en: Record<string, string>;
  readonly nb: Record<string, string>;
}

const dictEn: Record<string, string> = { ...commonEn };

const dictNb: Record<string, string> = { ...commonNb };

const registeredRefs = new WeakSet<object>([commonEn]);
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

/**
 * Norwegian parts that a page loads only when Norwegian is chosen (the plotter's, P5): each loader runs once, the
 * first time `wantLocale('nb')` is called (by `I18nProvider`) or at once when Norwegian is already wanted. Until its
 * part arrives, `translate` falls back to English for those keys.
 */
const nbLoaders: Array<() => Promise<readonly Record<string, string>[]>> = [];
let nbWanted = false;

function runNbLoaders(): void {
  for (const load of nbLoaders.splice(0)) {
    load().then(
      (parts) => {
        for (const part of parts) Object.assign(dictNb, part);
        notifyListeners();
      },
      () => undefined,
    );
  }
}

export function registerI18nNbLoader(load: () => Promise<readonly Record<string, string>[]>): void {
  nbLoaders.push(load);
  if (nbWanted) runNbLoaders();
}

/** Called with the active locale: Norwegian starts the loaders registered with `registerI18nNbLoader`. */
export function wantLocale(locale: Locale): void {
  if (locale !== 'nb' || nbWanted) return;
  nbWanted = true;
  runNbLoaders();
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
