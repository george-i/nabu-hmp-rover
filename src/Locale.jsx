import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LANGUAGE, isLanguage, LANGUAGE_STORAGE_KEY, loadLanguage, locales, saveLanguage, translate } from './i18n.js';

const LocaleContext = createContext(null);

export function LocaleProvider({ children }) {
  const [language, setLanguage] = useState(loadLanguage);
  useEffect(() => { document.documentElement.lang = language; }, [language]);
  useEffect(() => {
    function syncLanguage(event) {
      if (event.storageArea === window.localStorage && (event.key === LANGUAGE_STORAGE_KEY || event.key === null)) setLanguage(loadLanguage());
    }
    window.addEventListener('storage', syncLanguage);
    return () => window.removeEventListener('storage', syncLanguage);
  }, []);

  const value = useMemo(() => {
    const { formatLocale } = locales[language];
    const currency = new Intl.NumberFormat(formatLocale, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 });
    const date = new Intl.DateTimeFormat(formatLocale, { dateStyle: 'medium', timeStyle: 'medium' });
    return {
      language, formatLocale, money: value => currency.format(value), dateTime: value => date.format(value),
      t: (source, values) => translate(language, source, values),
      changeLanguage(next) {
        if (!isLanguage(next)) return;
        setLanguage(next);
        saveLanguage(next);
      },
    };
  }, [language]);

  return <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>;
}

export function useLocale() { return useContext(LocaleContext); }

export function LanguageMenu() {
  const { t, language, changeLanguage } = useLocale();
  return <select className="language-menu" aria-label={t('Language')} value={language} onChange={event => changeLanguage(event.target.value)}>
    {Object.entries(locales).map(([id, { label }]) => {
      const optionLabel = t(label);
      return <option key={id} value={id} lang={optionLabel === label ? DEFAULT_LANGUAGE : language}>{optionLabel}</option>;
    })}
  </select>;
}

