import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { getI18nRevision, LOCALES, subscribeI18n, translate, wantLocale } from './i18nCore';
import type { Locale, TranslationKey, TranslationVars } from './i18nCore';

export type { I18nDictModule, Locale, TranslationKey, TranslationVars } from './i18nCore';
export { hasTranslationKey, LOCALES, registerI18n, registerI18nModules, translate } from './i18nCore';

const STORAGE_KEY = 'site.lang';

function isLocale(value: string | null): value is Locale {
  return value === 'en' || value === 'nb';
}

export type TFunc = (key: TranslationKey | (string & {}), vars?: TranslationVars) => string;

export interface I18nContextValue {
  locale: Locale;
  setLocale: (next: Locale) => void;
  toggleLocale: () => void;
  t: TFunc;
  locales: readonly Locale[];
}

function defaultT(key: TranslationKey | (string & {}), vars?: TranslationVars): string {
  return translate('en', key, vars);
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  toggleLocale: () => {},
  t: defaultT,
  locales: LOCALES,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocaleState] = useState<Locale>('en');
  const [dictRev, setDictRev] = useState<number>(() => getI18nRevision());

  useEffect(() => {
    setDictRev(getI18nRevision());
    return subscribeI18n(() => setDictRev(getI18nRevision()));
  }, []);

  useEffect(() => {
    try {
      const stored = window.localStorage.getItem(STORAGE_KEY);
      if (isLocale(stored)) {
        setLocaleState(stored);
        document.documentElement.lang = stored;
      }
    } catch {
      // Ignore storage failures.
    }
  }, []);

  useEffect(() => {
    document.documentElement.lang = locale;
    wantLocale(locale);
  }, [locale]);

  const setLocale = useCallback((next: Locale) => {
    setLocaleState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures.
    }
    if (typeof document !== 'undefined') {
      document.documentElement.lang = next;
    }
  }, []);

  const toggleLocale = useCallback(() => {
    setLocale(locale === 'en' ? 'nb' : 'en');
  }, [locale, setLocale]);

  const t = useCallback(
    (key: TranslationKey | (string & {}), vars?: TranslationVars): string => {
      void dictRev;
      return translate(locale, key, vars);
    },
    [locale, dictRev],
  );

  const value = useMemo<I18nContextValue>(
    () => ({ locale, setLocale, toggleLocale, t, locales: LOCALES }),
    [locale, setLocale, toggleLocale, t],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
